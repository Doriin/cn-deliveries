/** A phone number as a link that starts a call. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
