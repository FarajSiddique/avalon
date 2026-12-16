const APEX_HOST = "avalononline.app";

const wwwHost = `www.${APEX_HOST}`;

export function wwwRedirect(request: Request): Response | undefined {
  const url = new URL(request.url);

  if (url.hostname !== wwwHost) {
    return undefined;
  }

  url.protocol = "https:";
  url.hostname = APEX_HOST;
  url.port = "";

  return Response.redirect(url.toString(), 301);
}
