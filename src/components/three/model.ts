import {
  type BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Bin } from "./kit";

export type Point = [number, number, number];

const up = new Vector3(0, 1, 0);

export class Model {
  private parts = new Map<Material, Array<BufferGeometry>>();

  add(material: Material, geometry: BufferGeometry, x = 0, y = 0, z = 0) {
    const list = this.parts.get(material) ?? [];

    geometry.translate(x, y, z);
    list.push(geometry);
    this.parts.set(material, list);
  }

  oval(
    material: Material,
    center: Point,
    radii: Point,
    tilt = 0,
    pitch = 0,
    segments = 12,
  ) {
    const geometry = new SphereGeometry(
      1,
      segments,
      Math.ceil(segments * 0.67),
    );

    geometry
      .scale(...radii)
      .rotateZ(tilt)
      .rotateX(pitch);
    this.add(material, geometry, ...center);
  }

  turned(
    material: Material,
    profile: Array<[number, number]>,
    segments = 32,
    width = 1,
    depth = 1,
  ) {
    const geometry = new LatheGeometry(
      profile.map(([r, y]) => new Vector2(r, y)),
      segments,
    );

    this.add(material, geometry.scale(width, 1, depth));
  }

  taper(
    material: Material,
    from: Point,
    to: Point,
    base: number,
    tip: number,
    sides = 12,
  ) {
    const direction = new Vector3(...to).sub(new Vector3(...from));
    const middle = direction
      .clone()
      .multiplyScalar(0.5)
      .add(new Vector3(...from));
    const geometry = new CylinderGeometry(tip, base, direction.length(), sides);
    const rotation = new Quaternion().setFromUnitVectors(
      up,
      direction.normalize(),
    );

    this.add(
      material,
      geometry.applyQuaternion(rotation),
      middle.x,
      middle.y,
      middle.z,
    );
  }

  cord(
    material: Material,
    radius: number,
    points: Array<Point>,
    closed = false,
  ) {
    const path = new CatmullRomCurve3(
      points.map((point) => new Vector3(...point)),
      closed,
    );

    this.add(
      material,
      new TubeGeometry(path, points.length * 3, radius, 6, closed),
    );
  }

  finish(bin: Bin) {
    const group = new Group();

    try {
      for (const [material, parts] of this.parts) {
        const merged = mergeGeometries(parts);

        if (!merged) {
          throw new Error("Incompatible model geometry");
        }

        group.add(new Mesh(bin.add(merged), material));
      }
    } finally {
      for (const parts of this.parts.values()) {
        for (const part of parts) {
          part.dispose();
        }
      }

      this.parts.clear();
    }

    return group;
  }
}
