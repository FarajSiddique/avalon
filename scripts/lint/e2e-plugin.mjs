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

const timerPromiseMessage =
  "A promise that only waits on a timer guesses how long the page needs, and a loaded CI runner takes longer: currentView's 500 ms wait (#156) and stage-resize's 200 ms waits (#164, #170) flaked this way. Await the thing itself: the ack, the frame, the observer read or the element. A wait that must let real time pass (a refill or a timeout under test) disables this line with the reason.";

function isTimerCall(node) {
  if (node?.type !== "CallExpression") {
    return false;
  }

  const callee = node.callee;

  if (callee.type === "Identifier") {
    return callee.name === "setTimeout";
  }

  return (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier" &&
    callee.property.name === "setTimeout" &&
    callee.object.type === "Identifier" &&
    (callee.object.name === "window" || callee.object.name === "globalThis")
  );
}

function onlyStatement(body) {
  if (body.type !== "BlockStatement") {
    return body;
  }

  if (body.body.length !== 1) {
    return null;
  }

  const [statement] = body.body;

  return statement.type === "ExpressionStatement" ? statement.expression : null;
}

function isTimerOnlyExecutor(executor) {
  if (
    executor?.type !== "ArrowFunctionExpression" &&
    executor?.type !== "FunctionExpression"
  ) {
    return false;
  }

  const [resolve] = executor.params;

  if (resolve?.type !== "Identifier") {
    return false;
  }

  const call = onlyStatement(executor.body);

  if (!isTimerCall(call)) {
    return false;
  }

  const [handler] = call.arguments;

  return isResolveHandler(handler, resolve.name);
}

function isResolveHandler(handler, resolveName) {
  if (handler?.type === "Identifier") {
    return handler.name === resolveName;
  }

  if (
    (handler?.type !== "ArrowFunctionExpression" &&
      handler?.type !== "FunctionExpression") ||
    handler.params.length > 0
  ) {
    return false;
  }

  const call = onlyStatement(handler.body);

  return (
    call?.type === "CallExpression" &&
    call.callee.type === "Identifier" &&
    call.callee.name === resolveName
  );
}

const noTimerPromise = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Bans promises that only resolve on a timer in browser tests; await the event instead.",
    },
  },
  create(context) {
    return {
      NewExpression(node) {
        if (
          node.callee.type === "Identifier" &&
          node.callee.name === "Promise" &&
          isTimerOnlyExecutor(node.arguments[0])
        ) {
          context.report({ node, message: timerPromiseMessage });
        }
      },
    };
  },
};

export default {
  meta: { name: "e2e" },
  rules: {
    "no-clock-run-for": noClockRunFor,
    "no-timer-promise": noTimerPromise,
  },
};
