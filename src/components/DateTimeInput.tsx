import React, { useState } from 'react';
import { useAppTheme } from '../context/ThemeContext';

interface DateTimeInputProps {
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
}

/** Theme-aware browser-native schedule control (16px prevents iOS Safari zoom on focus). */
const DateTimeInput: React.FC<DateTimeInputProps> = ({ value, onChange, accessibilityLabel }) => {
  const { mode, colors, radius } = useAppTheme();
  const [focused, setFocused] = useState(false);

  return (
    <input
      aria-label={accessibilityLabel}
      type="datetime-local"
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{
        width: '100%',
        minHeight: 54,
        boxSizing: 'border-box',
        border: `1px solid ${focused ? colors.primary : colors.border}`,
        borderRadius: radius.md,
        background: colors.surface,
        color: colors.text,
        padding: '12px 16px',
        fontSize: 16,
        fontFamily: 'inherit',
        colorScheme: mode === 'dark' ? 'dark' : 'light',
        outline: 'none',
      }}
    />
  );
};

export default DateTimeInput;
