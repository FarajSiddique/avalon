import { SideHead } from "./side-head";
import type { GuideRoom } from "./guide-room";
import { QUEST_INDEXES, hardQuestLine, teamRows } from "./guide-words";

const TABLE = "w-full text-center text-base tabular-nums";
const CAPTION = "text-ink-muted pb-1 text-left font-bold";
const HEAD = "border-line-strong border-b px-0.5 py-2 font-bold";
const CELL = "border-line border-b px-0.5 py-2 font-normal";

export function TeamTables({ room }: { room: GuideRoom | null }) {
  const rows = teamRows(room);
  const hardQuest = hardQuestLine(room);

  return (
    <>
      <table className={TABLE} data-guide-table="sides">
        <caption className={CAPTION}>How many are Good and Evil</caption>
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} text-left`}>
              Players
            </th>
            <th scope="col" className={HEAD}>
              <SideHead alignment="good" />
            </th>
            <th scope="col" className={HEAD}>
              <SideHead alignment="evil" />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.playerCount}>
              <th scope="row" className={`${CELL} text-left`}>
                {row.playerCount}
              </th>
              <td className={CELL}>{row.good}</td>
              <td className={CELL}>{row.evil}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className={TABLE} data-guide-table="quests">
        <caption className={CAPTION}>How many go on each quest</caption>
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} text-left`}>
              Players
            </th>
            {QUEST_INDEXES.map((index) => (
              <th key={index} scope="col" className={HEAD}>
                <span className="sr-only">Quest </span>
                {index + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.playerCount}>
              <th scope="row" className={`${CELL} text-left`}>
                {row.playerCount}
              </th>
              {QUEST_INDEXES.map((index) => (
                <td key={index} className={CELL}>
                  {row.quests[index]?.size}
                  {(row.quests[index]?.fails ?? 0) > 1 ? "*" : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hardQuest ? (
        <p className="text-ink-muted text-base leading-snug">* {hardQuest}</p>
      ) : null}
    </>
  );
}
