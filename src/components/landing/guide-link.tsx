import { Link } from "@tanstack/react-router";
import { focusAfterGuide, leaveForGuide } from "@/client/guide-return";
import { IconBook } from "@/components/ui/icons";

export function GuideLink() {
  return (
    <Link
      ref={focusAfterGuide}
      to="/how-to-play"
      onClick={leaveForGuide}
      className="sl-plain sl-rise sl-seq sl-title__lead mt-3 gap-2"
    >
      <IconBook size={18} />
      How to play
    </Link>
  );
}
