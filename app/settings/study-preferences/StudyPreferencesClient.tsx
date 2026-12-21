"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import StudyBuddyIcon from "@/components/StudyBuddyIcon";

interface UserSettings {
  cloudPracticeDraftsEnabled: boolean;
  lowDataModeEnabled: boolean;
}

type SettingKey = keyof UserSettings;

async function readSettings(response: Response): Promise<UserSettings> {
  if (!response.ok) throw new Error("Settings unavailable");
  const { settings } = await response.json();
  if (typeof settings?.cloudPracticeDraftsEnabled !== "boolean" ||
      typeof settings?.lowDataModeEnabled !== "boolean") {
    throw new Error("Invalid settings");
  }
  return {
    cloudPracticeDraftsEnabled: settings.cloudPracticeDraftsEnabled,
    lowDataModeEnabled: settings.lowDataModeEnabled,
  };
}

export default function StudyPreferencesClient({
  backHref,
  backLabel,
}: {
  backHref: string;
  backLabel: string;
}) {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState<SettingKey | null>(null);
  const [failed, setFailed] = useState<SettingKey | "load" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let active = true;
    fetch("/api/v1/settings", { cache: "no-store", signal: controller.signal })
      .then(readSettings)
      .then((result) => {
        if (active) setSettings(result);
      })
      .catch(() => {
        if (active) setFailed("load");
      })
      .finally(() => clearTimeout(timer));

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  async function updateSetting(key: SettingKey, value: boolean) {
    if (!settings || saving) return;
    const previous = settings;
    setSettings({ ...settings, [key]: value });
    setSaving(key);
    setFailed(null);

    try {
      const response = await fetch("/api/v1/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
        signal: AbortSignal.timeout(15_000),
      });
      setSettings(await readSettings(response));
    } catch {
      setSettings(previous);
      setFailed(key);
    } finally {
      setSaving(null);
    }
  }

  function retry() {
    if (failed === "load") {
      setFailed(null);
      setAttempt((count) => count + 1);
    } else if (failed && settings) {
      void updateSetting(failed, !settings[failed]);
    }
  }

  const cloudSyncPaused =
    settings?.cloudPracticeDraftsEnabled && settings.lowDataModeEnabled;

  return (
    <div className="mx-auto w-[90vw] max-w-3xl space-y-6 py-10">
      <div className="space-y-3">
        <Link
          href={backHref}
          className="text-sm font-medium text-primary-600 hover:underline"
        >
          {backLabel}
        </Link>
        <div className="flex items-center gap-3">
          <StudyBuddyIcon name="practice" size={52} />
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              Study preferences
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Control draft syncing, image loading, and mobile data use.
            </p>
          </div>
        </div>
      </div>

      {failed && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          <p role="alert">
            {failed === "load" ? "Could not load study preferences." : "Could not save study preferences."}
          </p>
          <button type="button" className="min-h-11 rounded-lg px-2 font-semibold underline" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {!settings && !failed && <p role="status">Loading study preferences…</p>}

      <section className="space-y-3">
        <SettingToggle
          title="Cloud-save practice drafts"
          description="Sync unfinished practice answers across devices when the connection allows it."
          checked={settings?.cloudPracticeDraftsEnabled ?? false}
          disabled={!settings || saving !== null}
          saving={saving === "cloudPracticeDraftsEnabled"}
          onChange={(checked) =>
            updateSetting("cloudPracticeDraftsEnabled", checked)
          }
        />

        <SettingToggle
          title="Low Data Mode"
          description="Pause background draft cloud sync and keep question images hidden until you choose to load them."
          checked={settings?.lowDataModeEnabled ?? false}
          disabled={!settings || saving !== null}
          saving={saving === "lowDataModeEnabled"}
          onChange={(checked) => updateSetting("lowDataModeEnabled", checked)}
        />
      </section>

      {cloudSyncPaused && (
        <p className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          Cloud practice drafts are enabled but paused while Low Data Mode is on.
        </p>
      )}
    </div>
  );
}

function SettingToggle({
  title,
  description,
  checked,
  disabled,
  saving,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  saving: boolean;
  onChange: (checked: boolean) => void;
}) {
  const toggleId = useId();
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-accent-200 bg-white p-5 shadow-sm">
      <div className="min-w-0 space-y-1">
        <h2 id={`${toggleId}-label`} className="text-base font-semibold text-gray-900">{title}</h2>
        <p id={`${toggleId}-description`} className="text-sm leading-6 text-gray-600">{description}</p>
        {saving && <p role="status" className="sr-only">Saving {title}…</p>}
      </div>

      <label className="relative inline-flex h-11 w-11 shrink-0 cursor-pointer items-center">
        <span className="sr-only">{title}</span>
        <input
          id={toggleId}
          role="switch"
          aria-labelledby={`${toggleId}-label`}
          aria-describedby={`${toggleId}-description`}
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="h-6 w-11 rounded-full bg-gray-300 transition-colors peer-checked:bg-primary-500 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-primary-700 peer-disabled:cursor-not-allowed peer-disabled:opacity-60" />
        <span className="study-switch-knob absolute left-1 h-4 w-4 rounded-full bg-white peer-checked:translate-x-5" />
      </label>
    </div>
  );
}
