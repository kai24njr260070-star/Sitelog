import { installFloatingTimer } from "./floating_timer.js";

document.body.classList.add("timer-popout-page");

installFloatingTimer({
  autoOpen: true,
  hideTab: true,
  popoutMode: true
});
