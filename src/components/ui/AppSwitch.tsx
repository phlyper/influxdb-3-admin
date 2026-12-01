import Switch from "@rc-component/switch";
import "@rc-component/switch/assets/index.css";

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

export default function AppSwitch({
  checked,
  onChange,
  disabled,
  className,
  "aria-label": ariaLabel
}: Props) {
  return (
    <Switch
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      className={className}
      aria-label={ariaLabel}
    />
  );
}