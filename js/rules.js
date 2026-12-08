export const rulebook = 'https://usapickleball.org/docs/rules/USAP-Official-Rulebook.pdf?court=2026';
export const rules = [
  { category: 'Match procedures', title: 'Choose first service and ends', reference: '§17.C.4', sources: [
    { page: 44, label: 'Rule 17.C.4 — Choose first service and ends' },
  ], text: 'Use a coin toss or another fair method. The winner chooses serve, receive, an end, or defers the first choice. The opponent chooses from the remaining options. Confirm the player starting on the right for each team.' },
  { category: 'Scoring', title: 'Call the score before serving', reference: '§4, §6.B–D', sources: [
    { page: 16, label: 'Section 4 — Scoring and winning a game' },
    { page: 19, label: 'Rules 6.B–D — Calling the score' },
  ], text: 'Call serving score, receiving score, then server number. Every doubles game starts at 0–0–2. Only the serving side scores a point. At 10–10 in a game to 11, keep playing until a team leads by two.' },
  { category: 'Doubles rotation', title: 'Identify server 1 and server 2', reference: '§5.B', sources: [
    { page: 17, label: 'Rule 5.B — Doubles service rotation' },
  ], text: 'The first serving team starts with a single server, designated server 2. After each side-out, the incoming right-court player starts as server 1. When server 1 loses a rally their partner serves as server 2. When server 2 loses, the other team serves. The same player serves from the other side after each point.' },
  { category: 'Receiving', title: 'Find the diagonal receiver', reference: '§5.B, §7.E', sources: [
    { page: 17, label: 'Rule 5.B — Doubles player positions' },
    { page: 23, label: 'Rule 7.E — Diagonal serve placement' },
  ], text: 'The receiver is the player diagonally across from the server. A right-court serve goes to the opponents’ right court from their perspective. At even team scores the starting right-court player is on the right. At odd scores they are on the left.' },
  { category: 'Serving', title: 'Serve diagonally from beyond the baseline', reference: '§7.A–D', sources: [
    { page: 21, label: 'Rules 7.A–D — Serving area and technique' },
  ], text: 'Start from the correct service area behind the baseline and serve into the diagonal service court beyond the kitchen line. USA Pickleball allows a volley serve or a drop serve, with separate motion and release requirements.' },
  { category: 'Net-touch serves', title: 'A serve can touch the net and stay live', reference: '§7.E, §13.B', sources: [
    { page: 23, label: 'Rule 7.E — Where a serve must land' },
    { page: 32, label: 'Section 13 — Net contact and supports' },
  ], text: 'If the ball clips the net and lands in the correct service court beyond the kitchen line, play continues. Call a fault if the serve lands short or touches the net support system.' },
  { category: 'Two-bounce rule', title: 'Allow the serve and return to bounce', reference: '§10.A', sources: [
    { page: 28, label: 'Rule 10.A — Two-bounce rule' },
  ], text: 'The receiving team must let the serve bounce. The serving team must then let the return bounce. After both bounces, players may volley from a legal position.' },
  { category: 'Non-volley zone', title: 'Watch feet and momentum near the kitchen', reference: '§11', sources: [
    { page: 30, label: 'Section 11 — Non-volley zone faults' },
  ], text: 'The lines are part of the kitchen. A volley is a fault if the player, their gear, or their momentum touches the zone or its lines. A player may stand there to play a ball that has bounced. Reestablish both feet outside the zone before volleying after leaving it.' },
  { category: 'Line calls', title: 'A line is in during a rally', reference: '§8, §19', sources: [
    { page: 24, label: 'Section 8 — Line calls' },
    { page: 49, label: 'Section 19 — Tournament line calls' },
  ], text: 'A ball on a line is in, except a serve that touches the kitchen line is short. When players make their own calls, give the opponent the benefit of doubt and call out only when certain.' },
  { category: 'Faults', title: 'Record the rally winner after a fault', reference: '§7–13, Appendix A', sources: [
    { page: 77, label: 'Appendix A — Faults and replays' },
  ], text: 'Common faults include hitting out, letting the ball bounce twice on your end, and an illegal volley in the kitchen. The opposing team wins the rally. PickleAssist determines whether that means a point, a change of server, or a side-out.' },
  { category: 'Double hits', title: 'Check whether the stroke was continuous', reference: '§10.D', sources: [
    { page: 28, label: 'Rule 10.D — Double hits' },
  ], text: 'A double contact can be legal when one player makes one continuous stroke in a single direction. Two distinct strokes or contact by both partners is a fault.' },
  { category: 'Timeouts', title: 'Standard team timeouts', reference: '§21.A', sources: [
    { page: 57, label: 'Rule 21.A — Standard team timeouts' },
  ], text: 'Each team may take two standard timeouts in a game to 11 or 15, or three in a game to 21. Each lasts up to one minute. Record an on-court timeout before the next serve, and give the required 15-second warning before resuming.' },
  { category: 'Court-end changes', title: 'Switch ends during a single or deciding game', reference: '§21.B', sources: [
    { page: 58, label: 'Rule 21.B — Changing ends during a game' },
  ], text: 'Switch ends when either team first reaches 6 in a game to 11, 8 in a game to 15, or 11 in a game to 21. Allow up to one minute. Keep the same server and service side. The app prompts for confirmation before play resumes.' },
  { category: 'Court-end changes', title: 'Switch ends and first service between games', reference: '§21.F, §24.A', sources: [
    { page: 61, label: 'Rule 21.F — Changes between games' },
    { page: 69, label: 'Rule 24.A — Starting server in self-officiated play' },
  ], text: 'Teams switch ends and the other team opens the next game. Allow up to two minutes. Each team may choose a different starting right-court player and should communicate the choice before play.' },
  { category: 'Sportsmanship', title: 'Escalate conduct issues', reference: '§22', sources: [
    { page: 62, label: 'Section 22 — Player conduct and penalties' },
  ], text: 'Ask players to keep calls clear and respectful. Escalate misconduct and technical penalties to the referee or tournament director. Record the ruling in the tournament’s official notes if needed.' },
  { category: 'Match procedures', title: 'Organizer-defined event settings', reference: 'Tournament policy · compare §15.C', sources: [
    { page: 40, label: 'Compare Rule 15.C — Official tournament scoring options' },
  ], text: 'The default local draw uses one game to 11 in early rounds and best of three to 11 in the semifinals and final. A single game to 11 in this elimination draw is an organizer choice. Confirm these formats and the governing rules with the organizer before the event.' },
];
