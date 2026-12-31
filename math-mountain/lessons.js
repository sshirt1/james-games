// 🏔️ Math Mountain's lessons: a few slides for each topic that show the idea with a picture, and a "your turn" to try.
// A slide is { say: what it says (a little HTML), pic: a picture from pics.js, try: { q, ch: answers to tap, ans } }.
import * as P from './pics.js';
const T = (q, ans, ch) => ({ q, ans: String(ans), ch: ch.map(String) });
export const LESSONS = {
  count: [
    { say: 'Touch each one as you count it, and say a number for each.', pic: P.things(4, '🍎') },
    { say: 'The <b>last</b> number you say is how many there are: 1, 2, 3, 4. Four apples!', pic: P.things(4, '🍎') },
    { say: 'Your turn! How many ducks?', pic: P.things(7, '🦆'), try: T('How many?', 7, [6, 7, 8, 5]) },
  ],
  add10: [
    { say: '<b>Adding</b> means putting groups together. 3 cookies and 2 more cookies…', pic: P.addPic(3, 2, '🍪') },
    { say: '…make 5 cookies. We write it <b>3 + 2 = 5</b>.', pic: P.things(5, '🍪') },
    { say: 'A quick trick: start at the bigger number and count on. 4… 5, 6, 7!', pic: P.addPic(4, 3, '⭐') },
    { say: 'Your turn!', pic: P.addPic(5, 2, '🎈'), try: T('5 + 2 = ?', 7, [6, 7, 8, 3]) },
  ],
  sub10: [
    { say: '<b>Taking away</b> means some go away. There are 6 fish…', pic: P.things(6, '🐟') },
    { say: '…and 2 swim off. 4 are left. We write it <b>6 − 2 = 4</b>.', pic: P.subPic(6, 2, '🐟') },
    { say: 'Your turn!', pic: P.subPic(8, 3, '🐞'), try: T('8 − 3 = ?', 5, [4, 5, 6, 11]) },
  ],
  add20: [
    { say: 'A ten frame holds 10. Filling it up first makes adding easy.', pic: P.tenFrames(8, 5) },
    { say: '8 + 5: give 2 of the 5 to the 8 to make <b>10</b>. 3 are left over. 10 + 3 = <b>13</b>.', pic: P.tenFrames(8, 5) },
    { say: 'Your turn! Make a ten first.', pic: P.tenFrames(9, 4), try: T('9 + 4 = ?', 13, [12, 13, 14, 5]) },
  ],
  sub20: [
    { say: 'To take away across 10, go down to 10 first. 14 − 6: take away 4 to get to 10…', pic: P.line(14, -4) },
    { say: '…then take away the other 2. 10 − 2 = <b>8</b>. So 14 − 6 = 8.', pic: P.line(10, -2) },
    { say: 'Your turn!', try: T('13 − 5 = ?', 8, [7, 8, 9, 18]) },
  ],
  tens: [
    { say: 'Ten ones make one <b>ten</b>. We bundle them into a stick.', pic: P.blocks(1, 0) },
    { say: '3 tens and 4 ones: 10, 20, 30… and 31, 32, 33, 34. The number is <b>34</b>.', pic: P.blocks(3, 4) },
    { say: 'The first digit tells the tens, the second the ones.', pic: P.blocks(5, 2) },
    { say: 'Your turn! What number is this?', pic: P.blocks(6, 3), try: T('What number?', 63, [36, 63, 9, 603]) },
  ],
  add100: [
    { say: 'Write the numbers one under the other: ones under ones, tens under tens.', pic: P.stack('47', '25', '+') },
    { say: 'Add the ones: 7 + 5 = 12. That\'s 1 ten and 2 ones. Write the 2 and <b>carry</b> the 1 ten.', pic: P.stack('47', '25', '+') },
    { say: 'Now the tens: 4 + 2 + the 1 you carried = 7. The answer is <b>72</b>.', pic: P.stack('47', '25', '+', '72') },
    { say: 'Your turn!', pic: P.stack('38', '46', '+'), try: T('38 + 46 = ?', 84, [74, 84, 714, 82]) },
  ],
  sub100: [
    { say: 'Line them up and start with the ones. 52 − 17: 2 take away 7 doesn\'t work…', pic: P.stack('52', '17', '−') },
    { say: '…so <b>borrow</b> a ten. 5 tens become 4 tens, and 2 ones become 12. 12 − 7 = 5.', pic: P.stack('52', '17', '−') },
    { say: 'Then the tens: 4 − 1 = 3. The answer is <b>35</b>.', pic: P.stack('52', '17', '−', '35') },
    { say: 'Your turn!', pic: P.stack('61', '24', '−'), try: T('61 − 24 = ?', 37, [37, 43, 47, 85]) },
  ],
  groups: [
    { say: '3 boxes with 4 donuts in each. How many donuts?', pic: P.groups(3, 4, '🍩') },
    { say: 'Count by 4s: 4, 8, 12. We write it <b>3 × 4 = 12</b>: "3 groups of 4".', pic: P.groups(3, 4, '🍩') },
    { say: 'Your turn!', pic: P.groups(4, 5, '⭐'), try: T('4 × 5 = ?', 20, [9, 16, 20, 25]) },
  ],
  times: [
    { say: 'Times tables are counting in groups, learned by heart. <b>5 × 3</b> is 5 + 5 + 5 = 15.', pic: P.groups(3, 5, '🍓') },
    { say: 'Turn it around and it\'s the same: 3 × 5 = 5 × 3. That halves what you have to learn!', pic: P.groups(5, 3, '🍓') },
    { say: 'Some tricks to remember:', pic: P.eq('× 2 → double it', '× 10 → put a 0 on the end', '× 9 → × 10, take away one group') },
    { say: 'Your turn!', try: T('9 × 6 = ?', 54, [45, 54, 56, 63]) },
  ],
  share: [
    { say: '12 cookies, 3 plates. Give one to each plate, again and again…', pic: P.share(12, 3, '🍪', 6) },
    { say: '…until they\'re all gone. Each plate has 4. We write it <b>12 ÷ 3 = 4</b>.', pic: P.share(12, 3, '🍪', 12) },
    { say: 'Your turn!', pic: P.share(10, 2, '🍓'), try: T('10 ÷ 2 = ?', 5, [4, 5, 8, 12]) },
  ],
  divide: [
    { say: 'Division is times backwards. 24 ÷ 6 asks: <b>what times 6 makes 24?</b>', pic: P.eq('24 ÷ 6 = ?', '? × 6 = 24') },
    { say: '4 × 6 = 24, so 24 ÷ 6 = <b>4</b>. If you know your times tables, you know division!', pic: P.groups(4, 6, '🧁') },
    { say: 'Your turn!', try: T('35 ÷ 7 = ?', 5, [4, 5, 6, 7]) },
  ],
  mulbig: [
    { say: 'Big times problems break into small ones. Split 23 into <b>20 and 3</b>.', pic: P.eq('23 × 4', '20 × 4 = 80', '3 × 4 = 12') },
    { say: 'Then add the parts together.', pic: P.eq('80 + 12 = 92', '23 × 4 = 92') },
    { say: 'Two-digit times two-digit works the same way.', pic: P.eq('23 × 14', '23 × 10 = 230', '23 × 4 = 92', '230 + 92 = 322') },
    { say: 'Your turn!', try: T('32 × 3 = ?', 96, [66, 93, 96, 99]) },
  ],
  longdiv: [
    { say: 'Long division shares a big number one digit at a time. 84 ÷ 4: how many 4s in 8 tens? <b>2</b>.', pic: P.eq('<u>8</u>4 ÷ 4', '8 ÷ 4 = 2 → 2_') },
    { say: 'Then the 4 ones: how many 4s in 4? <b>1</b>. So 84 ÷ 4 = <b>21</b>.', pic: P.eq('8<u>4</u> ÷ 4', '4 ÷ 4 = 1 → 21') },
    { say: 'Sometimes some are left over. 17 ÷ 5: 3 fives make 15, and <b>2</b> are left. We write <b>3 R 2</b>.', pic: P.share(17, 5, '🍬', 15) },
    { say: 'To type a remainder, tap the number, then <b>R</b>, then what\'s left.', try: T('23 ÷ 4 = ?', '5R3', ['5R3', '5R2', '6', '4R7']) },
  ],
  tenths: [
    { say: 'Cut a whole into 10 equal strips. Each strip is one <b>tenth</b>: 0.1.', pic: P.hundred(10, true) },
    { say: '3 strips are 3 tenths. We write <b>0.3</b>. The first place after the point is tenths.', pic: P.hundred(30, true) },
    { say: 'Cut it into 100 little squares: each one is a <b>hundredth</b>, 0.01. 35 of them is 0.35: 3 tenths and 5 hundredths.', pic: P.hundred(35) },
    { say: 'Your turn! How much is colored?', pic: P.hundred(47), try: T('Write it as a decimal', '0.47', ['0.47', '4.7', '47', '0.047']) },
  ],
  decadd: [
    { say: 'To add decimals, line up the <b>points</b>, one under the other. Then tenths are under tenths.', pic: P.stack('3.4', '1.25', '+') },
    { say: 'An empty place is a 0: 3.4 is the same as 3.40. Now add like whole numbers.', pic: P.stack('3.40', '1.25', '+') },
    { say: 'Bring the point straight down: 3.4 + 1.25 = <b>4.65</b>.', pic: P.stack('3.40', '1.25', '+', '4.65') },
    { say: 'Taking away works the same way. Your turn!', pic: P.stack('5.6', '2.3', '−'), try: T('5.6 − 2.3 = ?', '3.3', ['3.3', '3.9', '0.33', '7.9']) },
  ],
  dec10: [
    { say: 'Times 10 makes every digit worth 10 times more, so each digit <b>jumps one place left</b>.', pic: P.shift('3.25', 1, '32.5') },
    { say: 'Times 100: two jumps. Times 1000: three. 3.25 × 100 = <b>325</b>.', pic: P.shift('3.25', 2, '325') },
    { say: 'Divide by 10 is the other way: each digit jumps one place <b>right</b>. 47 ÷ 10 = 4.7.', pic: P.shift('47', -1, '4.7') },
    { say: 'Your turn!', try: T('6.8 × 100 = ?', 680, ['68', '680', '6.800', '0.068']) },
  ],
  decmul: [
    { say: '0.3 × 0.4 means 3 tenths <b>of</b> 4 tenths. Color 3 columns of a 100 square…', pic: P.grid(3, 0) },
    { say: '…and 4 rows. Where they cross, <b>12 little squares</b>: 12 hundredths. 0.3 × 0.4 = <b>0.12</b>.', pic: P.grid(3, 4) },
    { say: 'The quick way: forget the points and multiply the whole numbers.', pic: P.eq('0.3 × 0.4', '3 × 4 = 12') },
    { say: 'Then count the digits after the points in the problem: <b>2</b> in all. So the answer gets 2 digits after its point.', pic: P.eq('0.<u>3</u> × 0.<u>4</u> → 2 digits', '12 → 0.<u>12</u>') },
    { say: 'It works for any decimals. Check that it makes sense: 1.5 three times is 1.5 + 1.5 + 1.5 = 4.5 ✅', pic: P.eq('1.<u>5</u> × 3', '15 × 3 = 45', '→ 4.<u>5</u>') },
    { say: 'Your turn! 6 × 7 = 42, and how many digits after the points?', try: T('0.6 × 0.7 = ?', '0.42', ['4.2', '0.42', '42', '0.042']) },
    { say: 'One more! Check it makes sense: 2.5 is about 2 or 3, so the answer should be about 8.', try: T('2.5 × 3.2 = ?', '8', ['0.8', '8', '80', '8.25']) },
  ],
  decdiv: [
    { say: 'Share $4.80 with 4 friends. Divide like whole numbers: 480 ÷ 4 = 120…', pic: P.money('4.8', 4) },
    { say: '…and put the point in the answer <b>right above</b> the point in 4.80. Each friend gets <b>$1.20</b>.', pic: P.eq('480 ÷ 4 = 120', '4.80 ÷ 4 = 1.20') },
    { say: 'If it doesn\'t come out even, add 0s after the point and keep going.', pic: P.eq('7 ÷ 2 = 3 R 1 😕', '7.0 ÷ 2 = 3.5 🙂') },
    { say: 'Your turn! 63 ÷ 3 = 21. Where does the point go?', try: T('6.3 ÷ 3 = ?', '2.1', ['21', '2.1', '0.21', '3.3']) },
    { say: 'One more!', try: T('9 ÷ 4 = ?', '2.25', ['2.25', '2.5', '2R1', '0.44']) },
  ],
  divdec: [
    { say: '6 ÷ 0.5 asks: <b>how many halves fit in 6?</b> Two in each whole, so 12. Dividing by a small number can give a big answer!', pic: P.things(12, '🍊') },
    { say: 'The trick: make the number you divide by a whole number. Move <b>both</b> points the same number of places right.', pic: P.eq('6 ÷ 0.5', '60 ÷ 5 = 12') },
    { say: '4.2 ÷ 0.6: move both points 1 place: 42 ÷ 6 = <b>7</b>. Same answer, easier problem.', pic: P.shift('0.6', 1, '6') },
    { say: 'Two places after the point? Move both points 2 places.', pic: P.eq('1.44 ÷ 0.12', '144 ÷ 12 = 12') },
    { say: 'Your turn! Move both points first.', try: T('3.6 ÷ 0.4 = ?', 9, ['0.9', '9', '90', '1.44']) },
  ],
  decmix: [
    { say: 'Now all four with decimals! Look at the sign first.', pic: P.eq('+ and − : line up the points', '× : count the digits after the points') },
    { say: 'Dividing has two kinds.', pic: P.eq('÷ 4 : put the point right above', '÷ 0.4 : move both points first') },
    { say: 'Always check it makes sense: is the answer about the right size?', try: T('0.9 × 0.5 = ?', '0.45', ['4.5', '0.45', '1.4', '0.045']) },
  ],
  negadd: [
    { say: 'Numbers below 0 are <b>negative</b>, like −3 degrees on a cold day. On a number line they\'re left of 0.', pic: P.line(-3, 0) },
    { say: 'Adding moves right. −3 + 5: start at −3, jump 5 right. You land on <b>2</b>.', pic: P.line(-3, 5) },
    { say: 'Taking away moves left. 2 − 6: start at 2, jump 6 left, to <b>−4</b>.', pic: P.line(2, -6) },
    { say: 'Taking away a negative is the same as adding.', pic: P.eq('5 − (−3)', '5 + 3 = 8') },
    { say: 'Your turn! The − key makes a number negative.', pic: P.line(-6, 4), try: T('−6 + 4 = ?', -2, ['-2', '2', '-10', '10']) },
  ],
  negmul: [
    { say: 'First multiply like normal, then pick the sign.', pic: P.eq('same signs → +', 'different signs → −') },
    { say: 'Watch the signs:', pic: P.eq('−4 × 3 = −12', '−4 × −3 = 12') },
    { say: 'Division follows the same rule.', pic: P.eq('−20 ÷ 5 = −4', '−20 ÷ −5 = 4') },
    { say: 'Your turn!', try: T('−7 × −2 = ?', 14, ['14', '-14', '-9', '5']) },
  ],
  powers: [
    { say: '4² ("4 squared") means 4 × 4 = 16. It\'s a square of dots, 4 on each side.', pic: P.square(4) },
    { say: '2³ ("2 cubed") means three 2s multiplied.', pic: P.eq('2³ = 2 × 2 × 2 = 8') },
    { say: '√ goes backwards: √25 asks <b>what times itself makes 25?</b>', pic: P.eq('5 × 5 = 25', '√25 = 5') },
    { say: 'Your turn!', try: T('√49 = ?', 7, ['7', '24.5', '49', '9']) },
  ],
};
