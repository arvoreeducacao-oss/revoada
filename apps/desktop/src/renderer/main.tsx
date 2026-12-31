import "./lib/web-shim";
import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ShareBar } from "./components/ShareBar";
import "@fontsource-variable/open-sans/index.css";
import "@fontsource-variable/open-sans/standard-italic.css";
import "@fontsource-variable/figtree/index.css";
import "@fontsource/bangers/400.css";
import "@fontsource/pacifico/400.css";
import "@fontsource/press-start-2p/400.css";
import "@fontsource/lobster/400.css";
import "@fontsource/orbitron/400.css";
import "@fontsource/permanent-marker/400.css";
import "@fontsource/caveat/400.css";
import "@fontsource/cinzel/400.css";
import "@fontsource/fredoka/400.css";
import "@fontsource/monoton/400.css";
import "./styles.css";
import "./profile.css";
import "./room/room.css";
import "./games.css";
import { fitAboveKeyboard } from "./lib/keyboard";
import { applyTheme } from "./lib/theme";
import { installRangeFill, installTooltips } from "./lib/tooltip";
import { installAnimationFrameRateLimit } from "./lib/animation-frame-rate";

applyTheme();
fitAboveKeyboard();
installTooltips();
installRangeFill();
installAnimationFrameRateLimit();

const isShareBar = window.location.hash === "#share-bar";
const isProfileGallery = window.location.hash === "#profile-gallery";
const isCardGallery = window.location.hash === "#card-gallery";
const isSoundboardGallery = window.location.hash === "#soundboard-gallery";
if (isShareBar) document.documentElement.classList.add("share-bar-window");
const ProfileGallery = lazy(() => import("./components/ProfileGallery").then((m) => ({ default: m.ProfileGallery })));
const CardGallery = lazy(() => import("./components/CardGallery").then((m) => ({ default: m.CardGallery })));
const SoundboardGallery = lazy(() => import("./components/SoundboardGallery").then((m) => ({ default: m.SoundboardGallery })));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isShareBar ? <ShareBar /> : isProfileGallery ? <Suspense fallback={null}><ProfileGallery /></Suspense> : isSoundboardGallery ? <Suspense fallback={null}><SoundboardGallery /></Suspense> : isCardGallery ? <Suspense fallback={null}><CardGallery /></Suspense> : <App />}
  </StrictMode>,
);
