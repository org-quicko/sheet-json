export const NameUtils = {
  /**
   * Compares two names without regard to case, like `Sheet.getBlock` and `List.getItem`.
   */
  isSameName(name: string, otherName: string): boolean {
    return name.toLowerCase() === otherName.toLowerCase();
  },
};
