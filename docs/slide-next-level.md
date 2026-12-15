# Victory slide — specification

Goal: keep the completed puzzle visible; replace the four bottom actions with a same-width slide-to-next-level control. No victory modal.

Current accessibility behavior: a native `Continue to next level` button provides an alternative to dragging. Its retry label becomes `Retry next level`. It shares the slider's readiness and transition guards. The handle itself is hidden from the accessibility tree.

UX: preserve the win sound/celebration, then merge the four button surfaces into a single track. A paw handle starts left. A new pointer must start on the handle, travel right to at least 80%, then release. Short/reversed/cancelled gestures return smoothly. Show score/grade in the existing subtitle line. Load the next puzzle without blanking the completed one, animate it out only when the next puzzle is ready, then restore the normal actions and board assembly. Failure returns the same slider to a retry state.

Architecture: NextLevelSlide owns only the gesture, arming delay, loading/error and local progress. Existing game controller owns level preparation, one-in-flight guard, exit animation and level switch. App composes the action dock. No changes to rules, generation, IDs, scoring, Auto X, Undo, progress or persistence.

Risks/acceptance: no accidental last-tap activation or track-click progression; no double progression; no lost-input lock after pointercancel/lost capture/blur/resize; active touch remains captured off the handle; 320px portrait keeps all actions reachable. Turning a phone sideways shows the portrait prompt and returning keeps the same board. reduced motion has no animation wait; loading/error remain in the track; repeated wins and reload preserve existing progression semantics. The native alternative supports keyboard activation. Automated checks do not establish complete screen-reader accessibility; physical VoiceOver review remains separate.

Research: considered https://chanhdai.com/components/slide-to-unlock and https://motion.dev/docs/react-drag. The application currently uses React/lucide only; adding Motion for one control does not simplify the integration/morph/loading ownership. Implement a small original component using the browser pattern documented in https://www.w3.org/TR/pointerevents3/#pointer-capture; no third-party code copied and no added dependencies.

Tasks: (1) record failing public UI regression; (2) implement component and controller transition; (3) remove retired modal/styles, adapt existing win tests; (4) cover threshold/cancel/retry/loading/reduced motion/phone layouts; (5) review, format/lint/typecheck/build, full E2E/WebKit/offline. Keep feature branch unmerged until explicit deployment approval.
