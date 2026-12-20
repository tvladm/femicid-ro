import { signOut } from "@/app/admin/conectare/actions";
import { BUTTON } from "./ui";

export function SignOutButton({ className = BUTTON.link }: { className?: string }) {
  return (
    <form action={signOut}>
      <button type="submit" className={className}>
        Deconectare
      </button>
    </form>
  );
}
