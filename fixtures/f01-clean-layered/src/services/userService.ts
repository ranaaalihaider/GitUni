import { User } from "@/types/user";
import { formatEmail } from "@/utils/format";
export function getUser(id: string): User {
  return { id, name: "Ada", email: formatEmail("ada@example.com") };
}
