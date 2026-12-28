export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  return email.substring(0, 1) + "***" + email.substring(at);
}

export function maskPhone(phone: string): string {
  if (phone.length <= 3) return phone;
  return phone.substring(0, 3) + "***";
}
