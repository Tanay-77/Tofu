import { Composer } from "@/components/composer";
import { Mascot } from "@/components/mascot";

export default function Home() {
  return (
    <section className="home">
      <Mascot />
      <h1>What can I take off your <span>plate?</span></h1>
      <p className="tagline">You ask. Tofu calls.</p>
      <Composer />
    </section>
  );
}
