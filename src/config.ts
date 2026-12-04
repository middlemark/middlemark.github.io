/**
 * Where community crag contributions go. Leave a value empty to hide that route;
 * friends can always share crag files directly.
 */
export const COMMUNITY = {
  /** Maintainer address for crag submissions by email. */
  maintainerEmail: '',
  /** GitHub repository, e.g. 'https://github.com/owner/middlemark'. */
  repoUrl: 'https://github.com/middlemark/middlemark.github.io',
  /** The published app; shared trip links open here. Empty: links open wherever they were made. */
  // ?s= only changes the address chat apps cache previews by; raise it after changing the preview card.
  siteUrl: 'https://middlemark.github.io/?s=2',
  /** Branch pull requests target. */
  branch: 'main',
};
