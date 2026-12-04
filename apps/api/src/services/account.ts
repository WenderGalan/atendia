export function accountPayload(user: {
  _id: unknown;
  name?: string | null;
  login?: string | null;
  avatar?: string | null;
}) {
  return {
    id: String(user._id),
    name: user.name || '',
    login: user.login || '',
    avatar: user.avatar || '',
  };
}
