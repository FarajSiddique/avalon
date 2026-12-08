const runForMessage =
  "clock.runFor draws every animation frame on the way, and a phone drawing the scene in software took 35 s for 1.1 s of page time on CI (#97). Use clock.fastForward: each timer still fires once.";

function isClock(node) {
  if (node.type === "Identifier") {
    return node.name === "clock";
  }

  return (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier" &&
    node.property.name === "clock"
  );
}

const noClockRunFor = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Bans Playwright's clock.runFor in browser tests; use clock.fastForward.",
    },
  },
  create(context) {
    return {
      CallExpression(call) {
        const callee = call.callee;

        if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          callee.property.type === "Identifier" &&
          callee.property.name === "runFor" &&
          isClock(callee.object)
        ) {
          context.report({ node: callee.property, message: runForMessage });
        }
      },
    };
  },
};

export default {
  meta: { name: "e2e" },
  rules: { "no-clock-run-for": noClockRunFor },
};
