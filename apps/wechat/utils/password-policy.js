function validNewPassword(password) {
  if (typeof password !== 'string') return false;
  const length = Array.from(password).length;
  return length >= 6 && length <= 128 && /[A-Z]/.test(password) && /[a-z]/.test(password);
}

module.exports = { validNewPassword };
