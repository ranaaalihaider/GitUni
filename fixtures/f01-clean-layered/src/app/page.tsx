import { UserCard } from "@/components/UserCard";
import { getUser } from "@/services/userService";
export default function HomePage() {
  const u = getUser("1");
  return <UserCard name={u.name} email={u.email} />;
}
