"use client";
import { UploadBox } from "@/frontend/media/Upload";
import { clearAvatar } from "@/backend/media/actions";
import { useActionState, useState } from "react";
import { avatars, type Profile } from "@/shared/account/model";
import { languages } from "@/shared/domain/catalog";
import { Avatar } from "./Avatar";
import { updateProfile } from "@/backend/account/actions";
import type { Feedback } from "@/backend/auth/actions";

export function Settings({ user, email }: { user: Profile; email: string }) {
  const [result, action, busy] = useActionState(updateProfile, {} as Feedback);
  const [draft, set] = useState(user);
  return (
    <form action={action} className="account-box preferences">
      <h2>Profile</h2>
      {user.photo && (
        <div className="flex items-center gap-3">
          <Avatar {...user} /> Current photo
        </div>
      )}
      <details>
        <summary>Upload a private profile photo</summary>
        <UploadBox fixed="avatar" multiple={false} />
        {user.photo && (
          <button type="button" onClick={() => clearAvatar()}>
            Remove photo and use selected avatar
          </button>
        )}
      </details>
      <fieldset>
        <legend>Avatar</legend>
        <div className="avatars">
          {avatars.map((avatar) => (
            <label key={avatar}>
              <input
                type="radio"
                className="sr-only"
                aria-label={avatar}
                name="avatar"
                value={avatar}
                checked={avatar === draft.avatar}
                onChange={() => set({ ...draft, avatar })}
              />
              <Avatar
                display_name={draft.display_name || email}
                avatar={avatar}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        Display name
        <input
          required
          maxLength={60}
          name="display_name"
          value={draft.display_name}
          onChange={(e) => set({ ...draft, display_name: e.target.value })}
        />
      </label>
      <label className="field">
        Verified email
        <input readOnly type="email" value={email} />
      </label>
      <label className="field">
        Preferred story language
        <select
          name="language"
          value={draft.language}
          onChange={(e) =>
            set({ ...draft, language: e.target.value as Profile["language"] })
          }
        >
          {languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <h2>Notifications</h2>
      <p>
        Choose reminders and announcements. Payment and access updates are sent
        separately through available channels.
      </p>
      <label className="preference">
        <input
          type="checkbox"
          name="story_updates"
          checked={draft.story_updates}
          onChange={(e) => set({ ...draft, story_updates: e.target.checked })}
        />
        New stories, releases and announcements
      </label>
      <label className="preference">
        <input
          type="checkbox"
          name="access_reminders"
          checked={draft.access_reminders}
          onChange={(e) =>
            set({ ...draft, access_reminders: e.target.checked })
          }
        />
        Access expiry reminders
      </label>
      {result.error && (
        <div role="alert" className="form-error">
          {result.error}
        </div>
      )}
      {result.success && (
        <div role="status" className="form-success">
          {result.success}
        </div>
      )}
      <button disabled={busy} className="btn primary">
        {busy ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}
