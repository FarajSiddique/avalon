import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";

type ProtoLinkProps = Omit<ComponentProps<"a">, "href"> & { href: string };

export function ProtoLink({ href, ...rest }: ProtoLinkProps) {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- prototype-only untyped address, see above
  return <Link to={href as never} {...rest} />;
}
