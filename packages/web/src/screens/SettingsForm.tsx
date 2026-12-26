import { bufferDays, formatDays, settingsSchema, type Settings } from '@doeshka/core';
import { useState } from 'react';
import { api, errorText } from '../api';
import { useBackButton } from '../telegram';
import type { Notify } from '../types';
import { Field, numberText, parseNumber, Select } from '../ui/Field';

type BufferField = 'bufferPercent' | 'bufferMinDays' | 'bufferMaxDays';

const BUFFER_FIELDS: { field: BufferField; label: string }[] = [
  { field: 'bufferPercent', label: 'Доля срока, %' },
  { field: 'bufferMinDays', label: 'Не меньше, дней' },
  { field: 'bufferMaxDays', label: 'Не больше, дней' },
];
const EXAMPLE_TERMS = [7, 30, 180];

const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Old Android versions cannot list time zones; then the choice is between the current one and the phone's. */
function zoneOptions(current: string): string[] {
  const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set([current, deviceZone, ...known])].sort();
}

interface SettingsFormProps {
  settings: Settings;
  notify: Notify;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

export function SettingsForm({ settings, notify, onSaved, onClose }: SettingsFormProps) {
  const [digestTime, setDigestTime] = useState(settings.digestTime);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [zones] = useState(() => zoneOptions(settings.timezone));
  const [buffer, setBuffer] = useState<Record<BufferField, string>>({
    bufferPercent: numberText(settings.bufferPercent),
    bufferMinDays: numberText(settings.bufferMinDays),
    bufferMaxDays: numberText(settings.bufferMaxDays),
  });
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  useBackButton(onClose);

  const parsed = settingsSchema.safeParse({
    digestTime,
    timezone,
    bufferPercent: parseNumber(buffer.bufferPercent),
    bufferMinDays: parseNumber(buffer.bufferMinDays),
    bufferMaxDays: parseNumber(buffer.bufferMaxDays),
  });

  const save = async () => {
    setErrors(Object.fromEntries((parsed.error?.issues ?? []).map((issue) => [String(issue.path[0]), issue.message])));
    setFailure('');
    if (!parsed.success) return;
    setSaving(true);
    try {
      await api.updateSettings(parsed.data);
      await onSaved();
      notify({ text: 'Настройки сохранены' });
      onClose();
    } catch (error) {
      setFailure(errorText(error));
      setSaving(false);
    }
  };

  return (
    <form
      className="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h1>Напоминания и сроки</h1>
      <div className="card">
        <Field
          label="Время сводки"
          error={errors.digestTime && 'Укажите время'}
          hint="Бот пишет раз в день и только если пора что-то съесть или выбросить."
        >
          {(field) => <input {...field} type="time" value={digestTime} onChange={(event) => setDigestTime(event.target.value)} />}
        </Field>
        <Field label="Часовой пояс" error={errors.timezone}>
          {(field) => (
            <Select
              {...field}
              options={zones}
              labels={Object.fromEntries(zones.map((zone) => [zone, zone.replaceAll('_', ' ')]))}
              value={timezone}
              onChange={setTimezone}
            />
          )}
        </Field>
        {timezone !== deviceZone && (
          <div className="presets">
            <button type="button" onClick={() => setTimezone(deviceZone)}>
              Как в телефоне: {deviceZone.replaceAll('_', ' ')}
            </button>
          </div>
        )}
      </div>
      <div className="card">
        <p className="card-note">
          «Съесть до» наступает раньше срока на упаковке. Запас — это доля срока хранения в заданных границах.
        </p>
        {BUFFER_FIELDS.map(({ field: key, label }) => (
          <Field key={key} label={label} error={errors[key]}>
            {(field) => (
              <input
                {...field}
                type="text"
                inputMode="numeric"
                value={buffer[key]}
                onChange={(event) => setBuffer((current) => ({ ...current, [key]: event.target.value }))}
              />
            )}
          </Field>
        ))}
        {parsed.success && (
          <p className="card-note" aria-live="polite">
            {EXAMPLE_TERMS.map((term) => (
              <span key={term} className="example">
                Хранится {formatDays(term)} — запас {formatDays(bufferDays(term, null, parsed.data))}
              </span>
            ))}
          </p>
        )}
      </div>
      {failure && (
        <p className="failure" role="alert">
          {failure}
        </p>
      )}
      <button type="submit" className="button" disabled={saving}>
        {saving ? 'Сохраняю…' : 'Сохранить'}
      </button>
      <button type="button" className="button plain" onClick={onClose}>
        Отмена
      </button>
    </form>
  );
}
