import { MisoChatbot } from "@/components/miso-chatbot"

export default function Home() {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-3 sm:pt-4 pb-[env(safe-area-inset-bottom)]">
      <MisoChatbot />
    </section>
  )
}
