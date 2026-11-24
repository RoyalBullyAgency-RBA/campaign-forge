// The one way screens reach v2's data. Part 2 replaces what's behind this file and keeps its names.
export * from "./types";
export {
  completeness,
  displayName,
  emptyClient,
  FACADE_EXPLANATION,
  fieldLabel,
  isFilled,
  NEVER_DISPLAYED,
  newFacadePhone,
  OWN_EXPLANATION,
  tabFrom,
  TABS,
  toInput,
  type Field,
  type FieldShape,
  type Tab,
  type TabCompleteness,
  type TabKey,
} from "./fields";
export {
  clientIssues,
  colorProblem,
  emailProblem,
  IMAGE_ACCEPT,
  imageProblem,
  linkProblem,
  MAX_IMAGE_MB,
  NAME_REQUIRED,
  passwordProblem,
  trimmed,
} from "./validation";
export * from "./roles";
export { prepareImage } from "./clients";
export * from "./hooks";
