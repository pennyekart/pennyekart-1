export const PENNYEKART_PRODUCT_ORIGIN = "https://www.pennyekart.com";

export const buildProductUrl = (
  productId: string,
  coupon: string | null,
  _requestedSiteUrl: string | null,
): string => {
  const couponParam = coupon ? `?coupon=${encodeURIComponent(coupon)}` : "";
  return `${PENNYEKART_PRODUCT_ORIGIN}/product/${encodeURIComponent(productId)}${couponParam}`;
};