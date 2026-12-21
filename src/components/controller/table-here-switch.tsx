import { setTableHere, useTableHere } from "@/client/table-here";
import { Switch } from "@/components/ui/switch";
import { TABLE_HERE_LABEL, TABLE_HERE_NOTE } from "./controller-words";

export function TableHereSwitch() {
  const here = useTableHere();

  return (
    <div data-table-here={here ? "on" : "off"}>
      <Switch
        checked={here}
        onToggle={() => setTableHere(!here)}
        label={TABLE_HERE_LABEL}
        description={TABLE_HERE_NOTE}
      />
    </div>
  );
}
