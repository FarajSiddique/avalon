import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  type Mesh,
  MeshBasicMaterial,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { isMesh } from "./guards";
import { Bin } from "./kit";
import { Model } from "./model";

function boundsOf(geometry: BufferGeometry): Box3 {
  geometry.computeBoundingBox();

  return geometry.boundingBox ?? new Box3();
}

function meshes(group: ReturnType<Model["finish"]>): Array<Mesh> {
  return group.children.filter((child) => isMesh(child));
}

function boundsOfOnly(build: (model: Model) => void): Box3 {
  const model = new Model();

  build(model);
  const [mesh] = meshes(model.finish(new Bin()));

  if (!mesh) {
    throw new Error("No mesh");
  }

  return boundsOf(mesh.geometry);
}

describe("a batched model", () => {
  it("draws one mesh per material whatever the number of parts", () => {
    const gold = new MeshBasicMaterial();
    const cloth = new MeshBasicMaterial();
    const model = new Model();

    model.oval(gold, [0, 1, 0], [0.2, 0.3, 0.2]);
    model.turned(gold, [
      [0, 0],
      [0.4, 0.2],
      [0, 0.5],
    ]);
    model.taper(gold, [0, 0, 0], [0, 1, 0], 0.2, 0.1);
    model.cord(cloth, 0.05, [
      [0, 0, 0],
      [1, 1, 0],
      [2, 0, 0],
    ]);
    model.add(cloth, new BoxGeometry(1, 1, 1), 3, 0, 0);
    const parts = meshes(model.finish(new Bin()));

    expect(parts).toHaveLength(2);
    expect(parts.map((mesh) => mesh.material)).toEqual([gold, cloth]);
  });

  it("moves, scales and points each part where it was asked", () => {
    const material = new MeshBasicMaterial();

    const box = boundsOfOnly((m) =>
      m.add(material, new BoxGeometry(2, 2, 2), 5, 6, 7),
    );

    expect(box.min.toArray()).toEqual([4, 5, 6]);
    expect(box.max.toArray()).toEqual([6, 7, 8]);

    const oval = boundsOfOnly((m) =>
      m.oval(material, [1, 2, 3], [0.5, 1, 0.25]),
    );

    expect(
      oval.getCenter(new Vector3()).distanceTo(new Vector3(1, 2, 3)),
    ).toBeLessThan(1e-6);
    expect(oval.getSize(new Vector3()).y).toBeCloseTo(2);

    const taper = boundsOfOnly((m) =>
      m.taper(material, [0, 0, 0], [4, 0, 0], 0.5, 0.1),
    );

    expect(taper.min.x).toBeCloseTo(0);
    expect(taper.max.x).toBeCloseTo(4);
    expect(taper.getSize(new Vector3()).y).toBeCloseTo(1, 1);

    const turned = boundsOfOnly((m) =>
      m.turned(
        material,
        [
          [0, 0],
          [1, 0.5],
          [0, 1],
        ],
        32,
        2,
        0.5,
      ),
    );

    expect(turned.getSize(new Vector3()).x).toBeCloseTo(4, 1);
    expect(turned.getSize(new Vector3()).z).toBeCloseTo(1, 1);
    expect(turned.max.y).toBeCloseTo(1);

    const cord = boundsOfOnly((m) =>
      m.cord(material, 0.1, [
        [0, 0, 0],
        [2, 0, 0],
      ]),
    );

    expect(cord.min.x).toBeCloseTo(0);
    expect(cord.max.x).toBeCloseTo(2);
    expect(cord.getSize(new Vector3()).y).toBeCloseTo(0.2, 1);
  });

  it("disposes the parts, leaves the merged geometry to the bin and the materials to their owner", () => {
    const material = new MeshBasicMaterial();
    const materialDispose = vi.spyOn(material, "dispose");
    const part = new BoxGeometry(1, 1, 1);
    const partDispose = vi.spyOn(part, "dispose");
    const bin = new Bin();
    const model = new Model();

    model.add(material, part);
    model.oval(material, [0, 0, 0], [1, 1, 1]);
    const [mesh] = meshes(model.finish(bin));

    if (!mesh) {
      throw new Error("No mesh");
    }

    const mergedDispose = vi.spyOn(mesh.geometry, "dispose");

    expect(partDispose).toHaveBeenCalledOnce();
    expect(mergedDispose).not.toHaveBeenCalled();
    bin.dispose();
    expect(mergedDispose).toHaveBeenCalledOnce();
    expect(materialDispose).not.toHaveBeenCalled();
  });

  it("starts empty again after finishing", () => {
    const model = new Model();

    model.oval(new MeshBasicMaterial(), [0, 0, 0], [1, 1, 1]);
    model.finish(new Bin());
    expect(model.finish(new Bin()).children).toHaveLength(0);
  });

  it("refuses parts that cannot be merged and still frees them", () => {
    const material = new MeshBasicMaterial();
    const indexed = new BoxGeometry(1, 1, 1);
    const loose = new BoxGeometry(1, 1, 1).toNonIndexed();
    const dispose = [vi.spyOn(indexed, "dispose"), vi.spyOn(loose, "dispose")];
    const model = new Model();

    model.add(material, indexed);
    model.add(material, loose);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => model.finish(new Bin())).toThrow(
      "Incompatible model geometry",
    );

    for (const spy of dispose) {
      expect(spy).toHaveBeenCalledOnce();
    }

    expect(model.finish(new Bin()).children).toHaveLength(0);
  });
});
