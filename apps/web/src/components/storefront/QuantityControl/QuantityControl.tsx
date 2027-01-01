import { useEffect, useState } from "react";
import { FaMinus, FaPlus } from "react-icons/fa";

import { IconButton } from "../../ui";
import "./QuantityControl.scss";

interface QuantityControlProps {
  disabled?: boolean;
  max?: number;
  min?: number;
  onChange: (value: number) => void;
  value: number;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const QuantityControl = ({
  disabled = false,
  max = 99,
  min = 1,
  onChange,
  value,
}: QuantityControlProps) => {
  const normalizedMax = Math.max(min, max);
  const commit = (next: number) => onChange(clamp(next, min, normalizedMax));
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => { setDraft(null); }, [value]);
  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number(draft);
    setDraft(null);
    const next = Number.isSafeInteger(parsed) && draft.trim() ? clamp(parsed, min, normalizedMax) : value;
    if (next !== value) onChange(next);
  };

  return (
    <div className="hs-quantity-control">
      <IconButton
        disabled={disabled || value <= min}
        label="Giảm số lượng"
        onClick={() => commit(value - 1)}
        size="sm"
      >
        <FaMinus />
      </IconButton>
      <label>
        <span className="hs-visually-hidden">Số lượng</span>
        <input
          aria-label="Số lượng"
          disabled={disabled}
          inputMode="numeric"
          max={normalizedMax}
          min={min}
          onBlur={commitDraft}
          onChange={(event) => {
            const text = event.target.value;
            if (Number(text) > normalizedMax) {
              setDraft(null);
              commit(normalizedMax);
            } else setDraft(text);
          }}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commitDraft(); } }}
          type="number"
          value={draft ?? value}
        />
      </label>
      <IconButton
        disabled={disabled || value >= normalizedMax}
        label="Tăng số lượng"
        onClick={() => commit(value + 1)}
        size="sm"
      >
        <FaPlus />
      </IconButton>
    </div>
  );
};

export default QuantityControl;

