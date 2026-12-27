import type * as phone from 'libphonenumber-js/min';
import type { createActionButton, setButtonDisabled, setButtonLabel, disposeButtonsWithin } from './buttons';
import type { SavedProfile } from './contacts-table';

declare global {
  interface Window {
    libphonenumber: typeof phone;
    MeetQRContact: {
      normalizeLinkedIn: (value: unknown) => string;
      findDuplicates: (profiles: SavedProfile[]) => Set<string>;
    };
    MeetQRCapacity: { lengthProblem: (profile: SavedProfile) => string };
    MeetQRProfiles: {
      render: (container: HTMLElement, profiles: SavedProfile[], actions: {
        onLoad: (profile: SavedProfile) => void;
        onDelete: (uid: string) => void;
      }) => void;
    };
    MeetQRButtons: {
      setDisabled: typeof setButtonDisabled;
      setLabel: typeof setButtonLabel;
      create: typeof createActionButton;
      disposeWithin: typeof disposeButtonsWithin;
    };
  }
}
