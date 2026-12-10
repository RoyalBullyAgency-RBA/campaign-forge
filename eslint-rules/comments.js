// A comment can't switch a check off. ESLint's own comments are refused by `noInlineConfig`, and
// TypeScript's by `ban-ts-comment`; this fails the rest, in every file lint reads.
const SWITCHES =
  /(^|\s)(prettier-ignore|@ts-ignore|@ts-expect-error|@ts-nocheck|istanbul ignore|c8 ignore|v8 ignore)\b/;

export const MESSAGE =
  "No comment switches a check off. Fix what it found; if the check itself is wrong, that's a change to its config, which setup owns.";

export default {
  rules: {
    "no-switching-off": {
      meta: { type: "problem", schema: [] },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (SWITCHES.test(comment.value)) {
                context.report({ loc: comment.loc, message: MESSAGE });
              }
            }
          },
        };
      },
    },
  },
};
