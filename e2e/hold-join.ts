import type { BrowserContext } from "@playwright/test";

export function holdJoinAnswer(context: BrowserContext) {
  let sent: (() => void) | undefined;
  const held = {
    release: () => {},
    stateSent: new Promise<void>((resolve) => {
      sent = resolve;
    }),
  };

  return context
    .routeWebSocket(/\/api\/socket\//, (page) => {
      const server = page.connectToServer();
      const queue: Array<string | Buffer> = [];
      let joinAck: string | null = null;
      let holding = true;

      page.onMessage((message) => {
        const match = /^\{"id":(\d+),"event":"room:join"/.exec(String(message));

        if (match) {
          joinAck = `{"type":"ack","id":${match[1]},`;
        }

        server.send(message);
      });
      server.onMessage((message) => {
        const text = String(message);

        if (holding && joinAck && text.startsWith(joinAck)) {
          queue.push(message);

          return;
        }

        page.send(message);

        if (joinAck && text.startsWith('{"type":"state"')) {
          sent?.();
        }
      });

      held.release = () => {
        holding = false;

        for (const message of queue.splice(0)) {
          page.send(message);
        }
      };
    })
    .then(() => held);
}
