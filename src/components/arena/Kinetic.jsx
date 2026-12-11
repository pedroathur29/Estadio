// A title whose letters can be moved one at a time. Words stay whole when the line breaks, and
// screen readers get the plain text. `now` plays the entrance when the title appears, instead of
// waiting for the block it sits in to be scrolled into view.
export default function Kinetic({ text, now = false }) {
  let i = 0;
  return (
    <>
      <span className="sr-only">{text}</span>
      {/* keyed by the text, so a new title plays its entrance again */}
      <span className={now ? 'k k-now' : 'k'} aria-hidden="true" key={text}>
        {text.split(' ').map((word, w) => (
          <span key={w}>
            {w > 0 && ' '}
            <span className="word">
              {[...word].map((ch, c) => (
                <span className="ch" key={c} style={{ '--i': i++ }}>
                  {ch}
                </span>
              ))}
            </span>
          </span>
        ))}
      </span>
    </>
  );
}
