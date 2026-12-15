import { CLOAK_TOKENS, SKIN_TOKENS } from "@/client/avatar";
import { cssVars } from "@/client/css-vars";
import type { Avatar, Body, Headwear } from "@/shared/avatar";

const SHOULDERS: Record<Body, string> = {
  male: "M8 64C8 50 16 42 32 42C48 42 56 50 56 64Z",
  female: "M13 64C14 52 22 43 32 43C42 43 50 52 51 64Z",
};

const SHOWS_HAIR: ReadonlySet<Headwear> = new Set(["bare", "circlet"]);
const LONG_HAIR_UNDER: ReadonlySet<Headwear> = new Set([
  "bare",
  "circlet",
  "cap",
  "wizard",
]);

export function LookThumb({ look }: { look: Avatar }) {
  const hood = look.headwear === "hood";

  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className="sl-look-thumb"
      style={cssVars({
        "--look-skin": `var(${SKIN_TOKENS[look.skin]})`,
        "--look-cloak": `var(${CLOAK_TOKENS[look.cloak]})`,
      })}
    >
      {hood ? (
        <path
          className="sl-look-thumb__cloak-deep"
          d="M15 41C13 22 21 11.5 32 11.5C43 11.5 51 22 49 41Z"
        />
      ) : null}
      {look.body === "female" && LONG_HAIR_UNDER.has(look.headwear) ? (
        <path
          className="sl-look-thumb__hair"
          d="M20.5 26C19.5 42 23 47 26 47H38C41 47 44.5 42 43.5 26Z"
        />
      ) : null}
      <path className="sl-look-thumb__cloak" d={SHOULDERS[look.body]} />
      <rect
        className="sl-look-thumb__skin"
        x="28"
        y="35"
        width="8"
        height="8"
      />
      <path
        className="sl-look-thumb__trim"
        d="M23.5 44Q32 50 40.5 44"
        fill="none"
      />
      <ellipse
        className="sl-look-thumb__skin"
        cx="32"
        cy="27.5"
        rx="10.5"
        ry="11.5"
      />
      <circle className="sl-look-thumb__ink" cx="28" cy="29" r="1.35" />
      <circle className="sl-look-thumb__ink" cx="36" cy="29" r="1.35" />
      <path
        className="sl-look-thumb__smile"
        d="M29.5 33.5Q32 35.2 34.5 33.5"
        fill="none"
      />
      {SHOWS_HAIR.has(look.headwear) ? (
        <path
          className="sl-look-thumb__hair"
          d="M21 27C21 14 43 14 43 27C40 21 35.5 19.5 32 21C28.5 19.5 24 21 21 27Z"
        />
      ) : null}
      <HeadwearArt headwear={look.headwear} />
    </svg>
  );
}

function HeadwearArt({ headwear }: { headwear: Headwear }) {
  switch (headwear) {
    case "hood":
      return (
        <>
          <path
            className="sl-look-thumb__cloak-deep"
            d="M20.5 28C20.5 19 25.5 15.5 32 15.5C38.5 15.5 43.5 19 43.5 28C40 21.5 36 20 32 20C28 20 24 21.5 20.5 28Z"
          />
          <path
            className="sl-look-thumb__rim"
            d="M19.5 39C17.5 25 23 15.5 32 15.5C41 15.5 46.5 25 44.5 39"
            fill="none"
          />
        </>
      );
    case "helm":
      return (
        <>
          <path
            className="sl-look-thumb__cheek"
            d="M19.6 27V35.5L23.5 33.5V27ZM44.4 27V35.5L40.5 33.5V27Z"
          />
          <path
            className="sl-look-thumb__steel"
            d="M19.5 28C19.5 13.5 44.5 13.5 44.5 28Z"
          />
          <rect
            className="sl-look-thumb__steel"
            x="31"
            y="26"
            width="2"
            height="8"
          />
          <path className="sl-look-thumb__trim" d="M19 27.5H45" fill="none" />
          <path className="sl-look-thumb__gold" d="M32 10.5L34.2 15H29.8Z" />
        </>
      );
    case "circlet":
      return (
        <>
          <path
            className="sl-look-thumb__trim"
            d="M20.7 24.5Q32 20.6 43.3 24.5"
            fill="none"
          />
          <circle className="sl-look-thumb__gem" cx="32" cy="22.2" r="2" />
        </>
      );
    case "cap":
      return (
        <>
          <path
            className="sl-look-thumb__feather"
            d="M39 21C44 14 48 9 53 5.5C50.5 12 46.5 17.5 41.5 22.5Z"
          />
          <path
            className="sl-look-thumb__felt"
            d="M21.5 23C22 12.5 42 12.5 42.5 23Z"
          />
          <ellipse
            className="sl-look-thumb__felt-deep"
            cx="32"
            cy="23.5"
            rx="14"
            ry="2.8"
          />
        </>
      );
    case "wizard":
      return (
        <>
          <path
            className="sl-look-thumb__wizard"
            d="M22.5 23C26 14 30.5 6.5 41 3C36.5 8.5 38 14.5 41.5 23Z"
          />
          <ellipse
            className="sl-look-thumb__wizard-deep"
            cx="32"
            cy="23.5"
            rx="16"
            ry="3"
          />
        </>
      );
    case "bare":
      return null;
  }
}
