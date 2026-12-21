// Local OS faces only. No font files are embedded or served.
export function comparison() {
  const faces = [
    ["64Regular", 500, "normal"],
    ["65Medium", 750, "normal"],
    ["65MediumItalic", 800, "italic"],
    ["67Extrabold", 900, "normal"],
    ["67ExtraboldItalic", 900, "italic"],
  ];
  return (
    faces
      .map(
        ([face, weight, style]) =>
          `@font-face{font-family:LocalComparison;src:local("HeadingNowTrial-${face}");font-style:${style};font-weight:${weight};unicode-range:U+0020-002F,U+003A-007E,U+00A0-00FF}`,
      )
      .join("\n") +
    `
 html:root{--display-face:LocalComparison,ArenaNumerals,Archivo,system-ui,sans-serif}
 .arena h1,.gameScreen h2{transform-origin:left;transform:translate(2px,-.2vh) scaleX(1.59);font-size:1.83vw;-webkit-text-stroke:0}
 .arena article strong{font-style:italic;font-weight:800;text-transform:capitalize}
 .arena .pts span,.gameScreen .pts span{display:inline-block;font-size:.78em;transform:scaleX(1.27);margin-left:.14em}
 .arena .labels b,.arena aside p{font-weight:750;letter-spacing:.012em}
 .arena .row span{font-weight:500;letter-spacing:.015em}
 .arena .actions button,.gameScreen button{font-weight:900;letter-spacing:.058em;-webkit-text-stroke:.035em}
 .arena footer:before,.desk footer:before{content:"Local type study · Heading Now Trial by Zetafonts · numerals in Hubot Sans · "}
 @media(min-width:1000px) and (min-height:640px){
 .arena .labels b{transform:scaleX(1.14)}
 .arena .labels b:nth-child(2){transform-origin:left}
 .arena .row span{font-size:1.2vw;letter-spacing:.03em}
 .arena aside p{font-size:1.3vw}
 .arena .pts{line-height:5.55vh}
 .arena .actions button{padding-inline:1.45vw}
 .arena article strong{letter-spacing:.035em}
 }
 @media(max-width:999px),(max-height:639px){.arena h1,.gameScreen h2{font-size:21px;transform:scaleX(1.2);max-width:80%}}
 `
  );
}
