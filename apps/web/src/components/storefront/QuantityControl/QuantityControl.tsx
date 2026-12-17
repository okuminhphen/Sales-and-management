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
          onChange={(event) => commit(Number.parseInt(event.target.value, 10) || min)}
          type="number"
          value={value}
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

