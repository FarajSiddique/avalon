import { relative } from "node:path";
import { BASELINE_PATH, isDirective, readBaseline } from "../lib/comments.mjs";

const baseline = readBaseline();

const banned =
  "Comments are banned. Say it in code (names, types, tests), record a decision in docs/adr, or file an issue. Lint directives are allowed.";

const noComments = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Bans comments, ratcheted down by comments-baseline.json.",
    },
  },
  create(context) {
    return {
      Program(program) {
        const path = relative(process.cwd(), context.filename)
          .split("\\")
          .join("/");
        const comments = context.sourceCode
          .getAllComments()
          .filter((comment) => {
            const text =
              comment.type === "Line"
                ? `//${comment.value}`
                : `/*${comment.value}*/`;

            return comment.type !== "Shebang" && !isDirective(text);
          });
        const allowed = baseline[path] ?? 0;

        if (allowed === 0) {
          for (const comment of comments) {
            context.report({ loc: comment.loc, message: banned });
          }

          return;
        }

        if (comments.length > allowed) {
          context.report({
            loc: comments[0].loc,
            message: `${banned} This file has ${comments.length} comments and ${BASELINE_PATH} allows ${allowed}: delete the ones you added.`,
          });
        } else if (comments.length < allowed) {
          context.report({
            node: program,
            message: `This file now has ${comments.length} comments but ${BASELINE_PATH} still allows ${allowed}. Run pnpm comments:ratchet to lock in the progress.`,
          });
        }
      },
    };
  },
};

export default {
  meta: { name: "comments" },
  rules: { "no-comments": noComments },
};
