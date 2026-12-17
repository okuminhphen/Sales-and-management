import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

import "./FormField.scss";

type StableInputValue = string | number | readonly string[] | null | undefined;

export type FormFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value"
> & {
  error?: ReactNode;
  helperText?: ReactNode;
  label: ReactNode;
  value?: StableInputValue;
};

const FormField = forwardRef<HTMLInputElement, FormFieldProps>(
  function FormField(
    {
      "aria-describedby": ariaDescribedBy,
      className,
      error,
      helperText,
      id,
      label,
      required,
      value,
      ...inputProps
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? `hs-field-${generatedId}`;
    const helperId = `${inputId}-helper`;
    const errorId = `${inputId}-error`;
    const descriptionIds = [
      ariaDescribedBy,
      helperText ? helperId : undefined,
      error ? errorId : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

    return (
      <div className={["hs-form-field", className].filter(Boolean).join(" ")}>
        <label className="hs-form-field__label" htmlFor={inputId}>
          {label}
          {required && <span aria-hidden="true"> *</span>}
        </label>
        <input
          {...inputProps}
          aria-describedby={descriptionIds}
          aria-invalid={error ? true : undefined}
          className="hs-form-field__control"
          id={inputId}
          ref={ref}
          required={required}
          value={value ?? ""}
        />
        {helperText && (
          <p className="hs-form-field__helper" id={helperId}>
            {helperText}
          </p>
        )}
        {error && (
          <p className="hs-form-field__error" id={errorId} role="alert">
            {error}
          </p>
        )}
      </div>
    );
  },
);

export default FormField;

