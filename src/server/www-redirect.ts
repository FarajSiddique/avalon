const APEX_HOST = "avalononline.app";

const wwwHost = `www.${APEX_HOST}`;

export function wwwRedirect(request: Request): Response | undefined {
  const url = new URL(request.url);

  if (url.hostname !== wwwHost) {
    return undefined;
  }

  const target = new URL(
    `${url.pathname}${url.search}`,
    `https://${APEX_HOST}`,
  );

  return Response.redirect(target.toString(), 301);
}
