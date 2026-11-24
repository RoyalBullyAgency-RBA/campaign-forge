/** A picture that belongs to a client. An id's file never changes: a replacement is a new image. */
export type ClientImage = { id: string; name: string; type: string; size: number; url: string };

/** A Facade phone and the platform it's for, such as Facebook. */
export type FacadePhone = { id: string; platform: string; phone: string };

/** Everything a person fills in about a client. Only one of the two names is required. */
export type ClientInput = {
  legalName: string;
  stageName: string;
  facadePhones: FacadePhone[];
  facadeEmail: string;
  website: string;
  ownPhone: string;
  ownEmail: string;
  services: string[];
  cities: string[];
  offers: string[];
  ownerName: string;
  ownerSay: string;
  ownerPhotos: ClientImage[];
  voice: string;
  logos: ClientImage[];
  tagline: string;
  /** Each written #RRGGBB. */
  colors: string[];
  referenceImages: ClientImage[];
  reelInstructions: string;
};

export type Client = ClientInput & { id: string; createdAt: string; updatedAt: string };

export type FieldKey = keyof ClientInput;

/** One thing wrong with what was typed. `index` is the row when the field is a list. */
export type Issue = { field: FieldKey; index?: number; message: string };

export type DataErrorCode =
  | "invalid"
  | "not-found"
  | "not-allowed"
  | "storage-full"
  | "storage-unavailable";

/** Every failure from the data module. `message` is ready to show. */
export class DataError extends Error {
  constructor(
    readonly code: DataErrorCode,
    message: string,
    readonly issues: Issue[] = [],
  ) {
    super(message);
    this.name = "DataError";
  }
}

export type Role = "Owner" | "Admin" | "Member";

export type Person = { id: string; name: string; email: string; role: Role; isYou: boolean };

export type Invite = { id: string; name: string; email: string; role: Role; link: string };

export type KeyProvider = "leonardo" | "elevenlabs" | "claude";

/** Whether a key is connected and when it last changed. Never the key. */
export type ApiKeyStatus = {
  provider: KeyProvider;
  label: string;
  connected: boolean;
  lastChanged: string | null;
};
