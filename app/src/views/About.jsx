export default function About({ meta, species }) {
  const matched = species.filter((s) => s.traits).length;
  return (
    <section className="about" id="about">
      <h2>Notes and sources</h2>

      <h3>What this visualization adds</h3>
      <p>
        Spring advancement in butterflies is well documented. Long-term monitoring in Britain [1], California [2] and
        museum records across North America [4, 5] all show adults flying earlier in warmer years, and the response forms
        part of the global climate “fingerprint” [3]. Most of that work measures one stage (adult flight), in one region, as
        one summary number per species. Chrysalis extends it in three ways: (a) it uses iNaturalist’s <em>life-stage
        annotations</em> to show the whole egg, caterpillar, chrysalis and adult calendar for {species.length} species at once; (b) it
        lets the reader compare each species across <em>years</em>, <em>latitude bands</em> and <em>spring temperature</em> in
        linked views, instead of reading a table of coefficients; and (c) it places field-guide flight periods and species
        traits (LepTraits [6]) next to the observed calendars, so readers can see which kinds of butterflies respond most,
        which earlier comparative studies tested statistically [4].
      </p>

      <h3>Data</h3>
      <ul>
        <li><b>iNaturalist</b> (api.inaturalist.org, v1). Research-grade observations in the United States and Canada, {meta.years[0]}–{meta.years[1]}.
          The {species.length} most-observed butterfly species (superfamily Papilionoidea). Weekly histograms per species × life stage
          (annotation term “Life Stage”: egg, larva, pupa, adult) × four latitude bands. A random sample of 200 records per species
          gives its latitude distribution.</li>
        <li><b>LepTraits 1.0</b> consensus traits [6]: voltinism, overwintering (diapause) stage, wingspan, flight months, habitat
          affinities, host-plant families. Matched by name for {matched} of {species.length} species (a few through synonyms that share an epithet within the same family).</li>
        <li><b>ERA5</b> reanalysis [7] daily mean 2 m temperature, via the Open-Meteo archive API, averaged over 6–7 land points per band.
          Spring = March–May mean; anomalies relative to {meta.climateBaseline.join('–')}.</li>
      </ul>

      <h3>Metrics</h3>
      <ul>
        <li><b>Onset</b> and <b>median date</b>: day of year by which 10% and 50% of a year’s records of a stage were made (interpolated from weekly bins),
          computed only where a species × stage × band × year has ≥ {meta.minN} records.</li>
        <li><b>Temperature sensitivity</b> (days per °C): least-squares slope of onset against spring anomaly, after centring both within each latitude band
          (band fixed effects), pooled across bands. This means a shift in where people observe cannot pose as a change in timing. At least {meta.minYears} band-years are required.
          The same approach gives the <b>trend</b> in days per decade.</li>
        <li><b>Observer-effort correction</b> (on by default): each week’s count is divided by the count of <em>all</em> butterfly records of the same stage,
          band and year. iNaturalist participation has grown very quickly and is itself seasonal [8]. Without this step, growth in winter and early-spring
          activity can look like a phenological shift.</li>
        <li><b>Calendar “Change” mode</b>: each period’s weekly distribution is normalised to sum to one; the difference ({meta.late.join('–')} minus {meta.early.join('–')})
          is scaled to the row’s largest change.</li>
      </ul>

      <h3>Limitations</h3>
      <ul>
        <li>Opportunistic records measure when people <em>see</em> butterflies, not abundance. Effort correction reduces this bias but does not remove it.</li>
        <li>Egg and pupa records are sparse for most species, so those strips are often blank or noisy. Strips with fewer than 10 records are hidden.</li>
        <li>For multivoltine and migratory species (e.g. Monarch, Painted Lady), percentiles mix generations and migrants; their sensitivities are harder to interpret.</li>
        <li>Fourteen years is a short window. Early years (2012–2016) have far fewer records, so trends are less certain than temperature sensitivities.</li>
        <li>Correlation with spring temperature is not proof of cause. The view shows co-variation that experiments and process models [5] can test.</li>
      </ul>

      <h3>Visualization design</h3>
      <p>Four coordinated views [9] follow “overview first, zoom and filter, then details on demand” [10]: a trait scatter (overview + brushing), a
        species × week calendar (comparison across species), latitude and year small multiples (comparison within a species), and a detail card.
        Built with React and D3 [11]. Every colour set was checked with a colour-vision-deficiency simulator: one hue per life stage (gold, green, pink, violet),
        and an orange to blue diverging scale where orange means <em>earlier</em> or <em>warmer</em> and blue means later or cooler.
        Orange and blue are kept out of the stage colours so they only ever mean direction.</p>

      <h3>References</h3>
      <ol className="refs">
        <li>Roy, D. B., &amp; Sparks, T. H. (2000). Phenology of British butterflies and climate change. <i>Global Change Biology</i>, 6(4), 407–416.</li>
        <li>Forister, M. L., &amp; Shapiro, A. M. (2003). Climatic trends and advancing spring flight of butterflies in lowland California. <i>Global Change Biology</i>, 9(7), 1130–1135.</li>
        <li>Parmesan, C., &amp; Yohe, G. (2003). A globally coherent fingerprint of climate change impacts across natural systems. <i>Nature</i>, 421, 37–42.</li>
        <li>Diamond, S. E., Frame, A. M., Martin, R. A., &amp; Buckley, L. B. (2011). Species’ traits predict phenological responses to climate change in butterflies. <i>Ecology</i>, 92(5), 1005–1012.</li>
        <li>Kharouba, H. M., Paquette, S. R., Kerr, J. T., &amp; Vellend, M. (2014). Predicting the sensitivity of butterfly phenology to temperature over the past century. <i>Global Change Biology</i>, 20(2), 504–514.</li>
        <li>Shirey, V., Larsen, E., Doherty, A., et al. (2022). LepTraits 1.0: A globally comprehensive dataset of butterfly traits. <i>Scientific Data</i>, 9, 382.</li>
        <li>Hersbach, H., Bell, B., Berrisford, P., et al. (2020). The ERA5 global reanalysis. <i>Quarterly Journal of the Royal Meteorological Society</i>, 146(730), 1999–2049.</li>
        <li>Di Cecco, G. J., Barve, V., Belitz, M. W., Stucky, B. J., Guralnick, R. P., &amp; Hurlbert, A. H. (2021). Observing the observers: How participants contribute data to iNaturalist and implications for biodiversity science. <i>BioScience</i>, 71(11), 1179–1188.</li>
        <li>Roberts, J. C. (2007). State of the art: Coordinated &amp; multiple views in exploratory visualization. <i>Proc. CMV 2007</i>, 61–71. IEEE.</li>
        <li>Shneiderman, B. (1996). The eyes have it: A task by data type taxonomy for information visualizations. <i>Proc. IEEE Symposium on Visual Languages</i>, 336–343.</li>
        <li>Bostock, M., Ogievetsky, V., &amp; Heer, J. (2011). D³: Data-driven documents. <i>IEEE Transactions on Visualization and Computer Graphics</i>, 17(12), 2301–2309.</li>
      </ol>
      <p className="note">Data generated {meta.generated}. Observation photos © their iNaturalist authors under the licences shown. Course project for CS-GY 6313 Information Visualization, NYU Tandon, Fall 2026.</p>
    </section>
  );
}
