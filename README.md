# Violin tuner

A tuner for the violin only. Play an open string: the bead on that string sits below the line when it is too low and above it when it is too high. Bring it to the line and the screen turns green.

It is a web page. It works in Chrome and Safari, can be added to the Home Screen, and then works without the internet. The sound never leaves the device.

## Why it is made for a violin

- **Pure fifths.** Violins are tuned so that neighbouring strings are a pure fifth (3:2) apart. Most tuners aim at the equal steps of a piano, which puts D 2 cents, and G 4 cents, too high for that, and E 2 cents too low. "Same as a piano" is in the settings, for playing with a keyboard. (A cent is a hundredth of a semitone.)
- **Only four notes to choose from,** so it does not jump to a wrong note. When a string is far from all four, it asks which one it is.
- **Talking does not disturb it.** A string holds its pitch from the start and a voice slides about, so a word said while you turn a screw does not wipe the advice.
- **It judges the stroke, not the moment.** A bow makes the pitch waver, so the number is the average of the last 0.7 seconds. "In tune" means within 2 cents, and staying there for 0.7 seconds. When the note moves a lot, it says so: bow more lightly.
- **It warns** when a string is more than a semitone too high, before it snaps.
- **It says what to turn, and which way.** Up to 50 cents out it is the fine tuner, right to go up; further out it is the peg, up to the scroll to tighten. A picture shows which one. The advice stays while you put the bow down. Settings has a choice for violins with a fine tuner on the E string only.

The directions come from [Violin For Dummies](https://www.dummies.com/article/academics-the-arts/music/instruments/violin-fiddle/working-the-violins-pegs-and-fine-tuners-143279) and [Violin Online](https://violinonline.com/tuning.htm), the order of the pegs from [Violinspiration](https://violinspiration.com/how-to-tune-a-violin-with-the-pegs/).

## Songs, for someone who has never played

The second tab has six easy tunes: Hot Cross Buns, Mary Had a Little Lamb, Twinkle, Ode to Joy, Jingle Bells and Happy Birthday. For each note it shows which string to bow and which finger presses it.

- **It waits for you.** "Listen to me" goes on by itself when the right note has sounded, so both hands stay on the violin. A note within 40 cents is good enough here. It does not judge the rhythm.
- **The bow may touch two strings.** That happens to beginners all the time. The right note still counts, and the page says which other string the bow touched and marks it in the picture. It does not count when the other string is much the louder one. The tip in the help, a higher arm for the lower strings and the bow a little away from the fingerboard, comes from Violin For Dummies ([1](https://www.dummies.com/article/academics-the-arts/music/instruments/violin-fiddle/how-to-change-strings-with-the-bow-on-your-violin-143289/), [2](https://www.dummies.com/article/academics-the-arts/music/instruments/violin-fiddle/how-to-cross-strings-on-the-fiddle-146258/)).
- "Remove songs" under the list takes away a song that nobody wants any more, and puts it back. That is remembered on the device.
- The screen stays on while a song is open, and while the app listens. After 20 minutes without a touch or listening it may go off again.
- It says when a finger is too low or too high, and which way to slide it. It can also play one note, or the whole tune, slowly.
- **Open strings may ring on.** They do so for a while after the bow has left them. That is not called a wrong note, and it does not hide the next one.
- All tunes but one use one hand shape: finger 1 is a whole tone above the open string, 2 another whole tone, 3 a semitone more ([Violin For Dummies](https://www.dummies.com/article/academics-the-arts/music/instruments/violin-fiddle/how-to-place-your-left-hand-fingers-properly-to-play-the-fiddle-146274/)). The centimetres for a full-size violin are worked out from that, for a string of 32.8 cm. Those for a 1/4 violin (3, 5.5 and 6.5 cm) are worked out the same way, for the 26 cm string that [Larsen](https://larsenstrings.com/wp-content/uploads/2025/02/larsen-aurora-fractional-violin-2025.pdf) gives: 28, 54 and 65 mm. So the page says "about", and to trust the ear.
- Happy Birthday also needs "low 2", finger 2 close to finger 1, as in [Violinspiration's lesson](https://violinspiration.com/how-to-play-happy-birthday) in the same key, G major. Its notes are those of [Wikipedia](https://en.wikipedia.org/wiki/Happy_Birthday_to_You) and [noobnotes](https://noobnotes.net/happy-birthday-traditional/). The two short notes of "Hap-py" are even here, as in [a version for beginners](https://www.sheetmusicdirect.com/se/ID_No/1010390/Product.aspx). The song is in the public domain in the European Union and the United States (Wikipedia).
- The finger numbers of the other tunes were compared with [Meadowlark Violin Studio](https://meadowlarkviolin.squarespace.com/violinblog/easiest-violin-songs-ever-free-violin-tab-music). Its finger 4 on the D string is the open A here: the same note, and easier.

## How exact is it?

- Made-up notes with a known pitch, with hiss added: within a quarter of a cent (`tests/pitch.test.mjs`).
- Thirteen recordings of single violin strings, bowed and plucked, from the [University of Iowa](https://theremin.music.uiowa.edu/MISviolin2012.html): the right string every time. Next to a second method (fitting the overtones in the spectrum), the typical difference on the bowed strings was 0.2 cents or less. The recordings are not in this repository.
- Played through the whole tuner with the A set to match each string, 8 of the 9 bowed strokes were called in tune (the other was a loud stroke of one second). Set 5 cents or more off, none was.
- The six songs, put together from single bowed notes of the same University of Iowa set (soft and medium, short and long, with short and longer stops): followed to the end in 48 of 48 runs. A beginner's bow is rougher than that.
- The same with open strings that ring on, as in those recordings, where the D string takes half a second to fade to a third: 36 of 36, without a wrong remark. The hardest spot is "Hap-py birth", from the open D to finger 3 on A, an octave higher: heard in 227 of 234 strokes of two violinists while the D still rang.
- Two strings at once, made from single notes that another violinist bowed badly on purpose ([Good-sounds](https://zenodo.org/records/4588740), CC BY 4.0): with the second string half as loud, the right note counted in 330 of 330 strokes, and with both equally loud in 316 of 330. Finger 3 together with the open string below it cannot be told apart: the two are an octave apart and share every overtone.
- In the Iowa recordings a loud bow stroke moved the pitch by 10 cents or more, and a soft one stayed within about 2 cents either way. The bow matters more than the tuner.

## How it works

| File | What it does |
|---|---|
| `pitch.js` | Finds the pitch: McLeod and Wyvill's normalised square difference (2005), then sharpened over many cycles of the string |
| `reader.js` | Which string, how far off, is it steady, is it done; and what to turn, which way |
| `pictures.js` | The small pictures of the pegs, the fine tuners and the bow |
| `songs.js` | The tunes, following someone who plays one, and telling two strings apart by their overtones |
| `play.js`, `shelf.js` | The Songs tab, and the list of songs |
| `app.js` | The microphone, the picture, the reference note, the settings |
| `sw.js`, `tools/stamp.mjs` | A copy for use without the internet. After changing any file run `node tools/stamp.mjs` |

`node --test` runs the tests. `node tests/browser.cjs` plays made-up violin notes into a real browser as its microphone (needs Playwright).

Typefaces: Libre Caslon Text and Instrument Sans, both under the SIL Open Font License (see `fonts/`).
