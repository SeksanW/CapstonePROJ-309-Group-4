/* Renders a product description written in the admin's plain text box,
   with a few simple markers so it can be laid out in sections:

     [Design]              a line in square brackets → bold section heading
     **Material**          a line wrapped in ** → bold label
     ・Do not tumble dry   a line starting with ・ or "- " → bullet point
     (blank line)          space before the next block
     anything else         normal text (line breaks are kept)

   Plain descriptions with none of these still show as normal text. */

const HEADING = /^\[(.+)\]$/;
const LABEL = /^\*\*(.+)\*\*$/;
const BULLET = /^(?:・|- )\s*(.*)$/;

/* Groups lines into blocks (split on blank lines); inside a block,
   consecutive plain lines stay together as one paragraph. */
function parse(text) {
  const blocks = [];
  for (const raw of String(text || "").replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const nodes = [];
    for (const line of raw.split("\n").map((rawLine) => rawLine.trim())) {
      if (!line) continue;
      let match;
      if ((match = line.match(HEADING))) nodes.push({ type: "heading", text: `[${match[1].trim()}]` });
      else if ((match = line.match(LABEL))) nodes.push({ type: "label", text: match[1].trim() });
      else if ((match = line.match(BULLET))) {
        const last = nodes[nodes.length - 1];
        if (last?.type === "list") last.items.push(match[1]);
        else nodes.push({ type: "list", items: [match[1]] });
      } else {
        const last = nodes[nodes.length - 1];
        if (last?.type === "text") last.lines.push(line);
        else nodes.push({ type: "text", lines: [line] });
      }
    }
    if (nodes.length) blocks.push(nodes);
  }
  return blocks;
}

export default function ProductDescription({ text }) {
  const blocks = parse(text);
  if (!blocks.length) return null;

  return (
    <div className="pdp-desc">
      {blocks.map((nodes, blockIndex) => (
        <div key={blockIndex} className="pdp-desc__block">
          {nodes.map((node, index) => {
            if (node.type === "heading") return <h3 key={index} className="pdp-desc__heading">{node.text}</h3>;
            if (node.type === "label") return <h4 key={index} className="pdp-desc__label">{node.text}</h4>;
            if (node.type === "list")
              return (
                <ul key={index} className="pdp-desc__list">
                  {node.items.map((item, itemIndex) => (
                    <li key={itemIndex}>{item}</li>
                  ))}
                </ul>
              );
            return (
              <p key={index} className="pdp-desc__text">
                {node.lines.map((line, lineIndex) => (
                  <span key={lineIndex}>
                    {lineIndex > 0 && <br />}
                    {line}
                  </span>
                ))}
              </p>
            );
          })}
        </div>
      ))}
    </div>
  );
}
