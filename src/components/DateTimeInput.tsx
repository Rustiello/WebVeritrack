import React from 'react';

interface DateTimeInputProps {
  value: string;
  onChange: (value: string) => void;
  accessibilityLabel: string;
}

/** Browser-native schedule control; the native picker is unavailable on web. */
const DateTimeInput: React.FC<DateTimeInputProps> = ({ value, onChange, accessibilityLabel }) => (
  <input
    aria-label={accessibilityLabel}
    type="datetime-local"
    value={value}
    onChange={(event) => onChange(event.currentTarget.value)}
    style={{
      width: '100%', minHeight: 54, boxSizing: 'border-box', border: '1px solid #334155',
      borderRadius: 12, background: '#0f172a', color: '#f8fafc', padding: '12px 16px',
      fontSize: 16, fontFamily: 'inherit', colorScheme: 'dark',
    }}
  />
);

export default DateTimeInput;
