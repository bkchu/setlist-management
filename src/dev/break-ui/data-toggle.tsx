import { DATA_MODES, readDataMode } from "./fixtures";
import type { DataMode } from "./fixtures";

const MODE_LABELS: Record<DataMode, string> = {
  demo: "Demo",
  worst: "Worst case",
  empty: "Empty",
  one: "One",
  huge: "Huge",
};

/** Dev-only switch between real data and the break-ui fixtures; it reloads so no cached query keeps the old data. */
function DataToggle() {
  const activeMode = readDataMode();

  const selectMode = (mode: DataMode) => {
    const url = new URL(window.location.href);

    if (mode === "demo") {
      url.searchParams.delete("data");
    } else {
      url.searchParams.set("data", mode);
    }

    window.location.assign(url.toString());
  };

  return (
    <div
      style={{
        position: "fixed",
        bottom: 12,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 9999,
        display: "flex",
        gap: 2,
        padding: 3,
        borderRadius: 999,
        background: "#d4d4d4",
        font: "12px/1 system-ui, sans-serif",
      }}
    >
      {DATA_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          onClick={() => selectMode(mode)}
          style={{
            padding: "7px 10px",
            border: 0,
            borderRadius: 999,
            whiteSpace: "nowrap",
            cursor: "pointer",
            color: "#171717",
            background: mode === activeMode ? "#ffffff" : "transparent",
          }}
        >
          {MODE_LABELS[mode]}
        </button>
      ))}
    </div>
  );
}

export { DataToggle };
