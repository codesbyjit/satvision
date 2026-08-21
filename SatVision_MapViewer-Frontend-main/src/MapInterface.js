import React, { useRef, useEffect, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import Mumbai from "./assets/gateway-of-india-mumbai.svg";
import Delhi from "./assets/india-gate-delhi.svg";
import Kolkata from "./assets/victoria-memorial-kolkata.svg";
import Bengaluru from "./assets/vidhana-soudha-bengaluru.svg";
import Punjab from "./assets/goldtemp.svg";
import Jaipur from "./assets/hawa-mahal.svg";
import Ahmedabad from "./assets/jhulta-minar.svg";
import Hamburger from "hamburger-react";

// Backend API base (Flask on :5000). Override with REACT_APP_API_URL at build time.
const BACKEND = process.env.REACT_APP_API_URL || "http://localhost:5000";

// Add a georeferenced raster overlay from a base64 PNG returned by the backend.
// bbox is [min_lng, min_lat, max_lng, max_lat]; Leaflet bounds use [lat, lng].
const addOverlay = (mapRef, overlayRef, bbox, dataUrl) => {
  if (overlayRef.current) {
    mapRef.current.removeLayer(overlayRef.current);
    overlayRef.current = null;
  }
  const bounds = [
    [bbox[1], bbox[0]], // south-west [lat, lng]
    [bbox[3], bbox[2]], // north-east [lat, lng]
  ];
  overlayRef.current = L.imageOverlay(dataUrl, bounds).addTo(mapRef.current);
};

// Turn a raw backend image value into a browser-accessible source.
// Accepts: a full data: URL, an absolute http(s) URL, a backend-relative
// static route (e.g. /static/results/x.png), or a raw base64 string (the
// normal case). Anything else (e.g. a local filesystem path like
// /home/jit/.../result.png) is rejected so we never build an invalid
// data: URL that the browser would fail to fetch.
const toImageSrc = (raw) => {
  if (!raw) return null;
  if (raw.startsWith("data:")) return raw;
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  if (
    raw.startsWith("/static") ||
    raw.startsWith("/api/results") ||
    raw.startsWith("/results")
  ) {
    return `${BACKEND}${raw}`;
  }
  if (/^[A-Za-z0-9+/=_\-]+$/.test(raw)) {
    return `data:image/png;base64,${raw}`;
  }
  return null; // unrenderable value (e.g. filesystem path) -> skip gracefully
};

// Analyze the returned result image to derive an honest coverage summary and the
// dominant detected class colour. Runs entirely in the browser (canvas) so it
// needs no backend changes. The segmentation overlay blends the satellite image
// with a per-class colour map, so we quantize the colours and treat the largest
// non-background cluster as the "detected" land-cover class.
const analyzeResult = (bbox, dataUrl) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const W = 100, H = 100;
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, W, H);
      const px = ctx.getImageData(0, 0, W, H).data;
      // Quantize colours into coarse buckets and count them.
      const buckets = {};
      for (let i = 0; i < px.length; i += 4) {
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const q = `${R >> 5}-${G >> 5}-${B >> 5}`;
        if (!buckets[q]) buckets[q] = { n: 0, r: 0, g: 0, b: 0 };
        buckets[q].n++;
        buckets[q].r += R; buckets[q].g += G; buckets[q].b += B;
      }
      const arr = Object.values(buckets).sort((a, b) => b.n - a.n);
      const total = W * H;
      const bg = arr[0]; // dominant land-cover (background) bucket
      // Largest non-background bucket = the most prominent detected class.
      const detBucket = arr[1] || bg;
      const det = detBucket.n;
      const detColor = `#${[detBucket.r / det, detBucket.g / det, detBucket.b / det]
        .map((v) => Math.round(v).toString(16).padStart(2, "0"))
        .join("")}`;
      const pct = det / total;
      // AOI area (km^2) from the analysis bounding box.
      const latMid = (bbox[1] + bbox[3]) / 2;
      const kmLat = 111.32;
      const kmLng = 111.32 * Math.cos((latMid * Math.PI) / 180);
      const widthKm = Math.abs(bbox[2] - bbox[0]) * kmLng;
      const heightKm = Math.abs(bbox[3] - bbox[1]) * kmLat;
      const totalKm2 = widthKm * heightKm;
      resolve({
        detectedPct: pct,
        detectedColor: detColor,
        detectedKm2: pct * totalKm2,
        totalKm2,
      });
    };
    img.onerror = () =>
      resolve({ detectedPct: 0, detectedColor: "#7c3aed", detectedKm2: 0, totalKm2: 0 });
    img.src = dataUrl;
  });

// Static city list (coords are [lng, lat]).
const cities = [
  { name: "Bengaluru", coords: [77.5946, 12.9716], icon: Bengaluru },
  { name: "Delhi", coords: [77.209, 28.6139], icon: Delhi },
  { name: "Kolkata", coords: [87.7705796735, 22.8062154198], icon: Kolkata },
  { name: "Mumbai", coords: [72.8777, 19.076], icon: Mumbai },
  { name: "Punjab", coords: [76.6597635, 30.6958605], icon: Punjab },
  { name: "Jaipur", coords: [75.778885, 26.92207], icon: Jaipur },
  { name: "Ahmedabad", coords: [72.57895659691309, 23.03422397838913], icon: Ahmedabad },
];

function MapInterface() {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const overlayRef = useRef(null);
  const [isHamOpen, setHamOpen] = useState(false);
  const [toggle, setToggle] = useState(false);

  // Presets
  const initialValues = { name: "", longitude: 0, latitude: 0, deleted: false };
  const [formValues, setFormValues] = useState(initialValues);
  const [presets, setPresets] = useState([
    {
      name: "CGC",
      longitude: 76.665177,
      latitude: 30.686534,
      deleted: false,
    },
    {
      name: "IIT Delhi",
      longitude: 77.1928,
      latitude: 28.5457,
      deleted: false,
    },
    {
      name: "Vidhana Soudha",
      longitude: 77.5906,
      latitude: 12.9796,
      deleted: false,
    },
    {
      name: "Howrah Bridge",
      longitude: 88.3468,
      latitude: 22.5851,
      deleted: false,
    },
    {
      name: "IIT Bombay",
      longitude: 72.9133,
      latitude: 19.1334,
      deleted: false,
    },
    {
      name: "MNIT Jaipur",
      longitude: 75.8108,
      latitude: 26.864,
      deleted: false,
    },
  ]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormValues({ ...formValues, [name]: value });
    console.log(formValues);
  };

  // Fetch the satellite image + classification for the given AOI and draw the
  // overlay over that SAME bounding box. `loc` is the preset/city name so the
  // backend can pick the matching offline imagery + segmentation artifact.
  // `box` is [west, south, east, north]; when omitted we use the current view.
  const annotate = async (loc, box) => {
    if (!map.current) return;
    let bbox = box;
    if (!bbox) {
      const b = map.current.getBounds();
      bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    }
    try {
      const res = await fetch(`${BACKEND}/api/fetch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bbox, location: loc || currentCity }),
      });
      const data = await res.json();
      const dataUrl = toImageSrc(data.image);
      if (dataUrl) {
        addOverlay(map, overlayRef, bbox, dataUrl);
        let label = "Predicted class: —";
        try {
          const cres = await fetch(`${BACKEND}/api/classify/vgg16-eurosat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ img: data.image }),
          });
          const cdata = await cres.json();
          label = `Predicted class: ${cdata.class_name || cdata.class}`;
        } catch (e) {
          label = "Predicted class: (classification unavailable)";
        }
        const analysis = await analyzeResult(bbox, dataUrl);
        setEvalParams({
          image: dataUrl,
          label,
          detectedColor: analysis.detectedColor,
          detectedPct: analysis.detectedPct,
          detectedKm2: analysis.detectedKm2,
          totalKm2: analysis.totalKm2,
        });
      } else {
        setEvalParams({
          ...evalParams,
          label: `Fetch error: ${data.error || "unknown"}`,
        });
      }
    } catch (err) {
      console.error(err);
      setEvalParams({ ...evalParams, label: `Request failed: ${err}` });
    }
    setIsEvalParams(true);
  };

  // Review 2 Changes
  // const marker = new mapboxgl.Marker({
  //   draggable: true,
  // })
  //   .setLngLat([0, 0])
  //   .addTo(map.current);

  // marker.current.on("dragend", () => {
  //   const lngLat = marker.getLngLat();
  //   console.log(lngLat);
  // });

  const [isEvalParams, setIsEvalParams] = useState(false);
  const initialEvalParams = {
    image: null,
    label: "",
    detectedColor: "#7c3aed",
    detectedPct: 0,
    detectedKm2: 0,
    totalKm2: 0,
  };

  const [evalParams, setEvalParams] = useState(initialEvalParams);

  const [currentCity, setCurrentCity] = useState("Delhi");

  useEffect(() => {
    if (map.current) return; // initialize map only once
    const m = L.map(mapContainer.current, { zoomControl: true }).setView(
      [cities[1].coords[1], cities[1].coords[0]], // Delhi [lat, lng]
      12
    );
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        attribution: 'Imagery &copy; <a href="https://www.esri.com/">Esri</a>',
      }
    ).addTo(m);
    map.current = m;
    // Correct size after the layout settles (avoids recenter jitter).
    setTimeout(() => m.invalidateSize(), 0);
    // StrictMode-safe teardown so we never end up with two maps.
    return () => {
      m.remove();
      map.current = null;
      overlayRef.current = null;
    };
  }, []);

  // (Legacy addLayer removed; overlays are added via addOverlay.)

  return (
    <>
      <main className="relative h-screen w-screen overflow-hidden bg-zinc-100">
          <div ref={mapContainer} className="absolute inset-0 h-full w-full"></div>
          {isHamOpen ? (
            isEvalParams ? (
              <div className="absolute top-0 right-0 h-screen w-2/6 z-[1000] overflow-y-auto bg-zinc-100">
                <div className="min-h-screen p-3 flex flex-col gap-3">
                  <button
                    onClick={() => {
                      setIsEvalParams(false);
                      if (overlayRef.current && map.current) {
                        map.current.removeLayer(overlayRef.current);
                        overlayRef.current = null;
                      }
                    }}
                    className="self-start px-3 py-1.5 bg-white font-bold rounded-xl hover:bg-black hover:text-white"
                  >
                    ← Back
                  </button>

                  <div className="bg-white rounded-xl shadow-lg p-4 flex flex-col gap-3">
                    <h1 className="font-bold text-lg">Analysis Result</h1>

                    {evalParams && evalParams.image && (
                      <img
                        src={evalParams.image}
                        alt="SatVision segmentation overlay"
                        className="w-full rounded-lg border border-zinc-200"
                      />
                    )}

                    {evalParams && evalParams.label && (
                      <h2 className="font-bold text-violet-700 text-center">
                        {evalParams.label}
                      </h2>
                    )}

                    <div>
                      <h3 className="font-semibold text-sm text-zinc-500 mb-1">
                        Legend
                      </h3>
                      <div className="flex items-center gap-2 text-sm">
                        <span
                          className="inline-block w-4 h-4 rounded"
                          style={{ background: evalParams.detectedColor }}
                        ></span>
                        <span>Detected / segmented area</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm mt-1">
                        <span className="inline-block w-4 h-4 rounded bg-zinc-300"></span>
                        <span>Other land cover</span>
                      </div>
                    </div>

                    <div>
                      <h3 className="font-semibold text-sm text-zinc-500 mb-1">
                        Coverage
                      </h3>
                      <div className="flex justify-between text-sm">
                        <span>Detected area:</span>
                        <span>
                          {evalParams.detectedKm2
                            ? evalParams.detectedKm2.toFixed(1)
                            : "0.0"}{" "}
                          km²
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span>Total AOI:</span>
                        <span>
                          {evalParams.totalKm2
                            ? evalParams.totalKm2.toFixed(1)
                            : "0.0"}{" "}
                          km²
                        </span>
                      </div>
                      <div className="flex justify-between text-sm font-semibold">
                        <span>Coverage:</span>
                        <span>
                          {((evalParams.detectedPct || 0) * 100).toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="absolute top-0 right-0 h-screen w-2/6 z-[1000] overflow-y-auto bg-zinc-100">
                <div className="h-screen grid place-items-center bg-zinc-100">
                  <div className="flex bg-white rounded-xl p-3 gap-2">
                    <div
                      onClick={() => setToggle(false)}
                      className={
                        !toggle
                          ? "p-2 bg-black text-white rounded-xl"
                          : "p-2 hover:bg-slate-400 hover:text-white rounded-xl"
                      }
                    >
                      Cities
                    </div>
                    <div
                      onClick={() => setToggle(true)}
                      className={
                        toggle
                          ? "p-2 bg-black text-white rounded-xl"
                          : "p-2 hover:bg-slate-400 hover:text-white rounded-xl"
                      }
                    >
                      Presets
                    </div>
                  </div>
                  {!toggle ? (
                    <div className="bg-white rounded-xl gap-1 p-2 m-2">
                      <h1 className="font-bold text-2xl p-1 grid place-items-center text-center">
                        Select a city <br />
                        to visit
                      </h1>
                      <div className="flex flex-col gap-1">
                        {cities.map((city, index) => {
                          return (
                            <div
                              key={index}
                              className={
                                city.name === currentCity
                                  ? "rounded-xl p-1 bg-violet-600 text-white flex flex-col items-center"
                                  : "rounded-xl p-1 hover:bg-violet-100 flex flex-col items-center"
                              }
                              onClick={() => {
                                map.current.setView(
                                  [city.coords[1], city.coords[0]],
                                  13,
                                  { animate: true }
                                );
                                setCurrentCity(city.name);
                              }}
                            >
                              <img src={city.icon} alt={city.name}></img>
                              <p>{city.name}</p>
                            </div>
                          );
                        })}
                        <button
                          onClick={() => annotate(currentCity)}
                          className="p-1 bg-violet-400 hover:bg-violet-600 rounded-xl font-semibold text-white"
                        >
                          Annotate
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white rounded-xl gap-1 p-2 m-2 overflow-y">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setPresets([...presets, formValues]);
                          setFormValues(initialValues);
                        }}
                        className="p-2 flex flex-col gap-2"
                      >
                        <div className="flex flex-col">
                          <label>Name</label>
                          <input
                            className="border-2 rounded-lg p-2"
                            type="text"
                            name="name"
                            placeholder="Name"
                            onChange={handleChange}
                            value={formValues.name}
                          />
                        </div>
                        <div className="flex flex-col">
                          <label>Longitude</label>
                          <input
                            className="border-2 rounded-lg p-2"
                            type="number"
                            step="any"
                            name="longitude"
                            placeholder="Longitude"
                            onChange={handleChange}
                            value={formValues.longitude}
                          />
                        </div>
                        <div className="flex flex-col">
                          <label>Latitude</label>
                          <input
                            className="border-2 rounded-lg p-2"
                            type="number"
                            step="any"
                            name="latitude"
                            placeholder="Latitude"
                            onChange={handleChange}
                            value={formValues.latitude}
                          />
                        </div>
                        <button className="bg-slate-400 text-white rounded-lg p-2 hover:bg-black">
                          Add
                        </button>
                      </form>
                      <h1 className="text-center font-bold mt-4">
                        List of presets
                      </h1>
                      <div className="flex flex-col gap-4 mt-4">
                        {console.log("presets", presets)}
                        {presets &&
                          presets
                            .filter((preset) => {
                              return !preset.deleted;
                            })
                            .map((preset, index) => {
                              return (
                                <div
                                  key={index}
                                 onClick={() => {
                              setCurrentCity("");
                              // Move the map to the preset. setView animates and
                              // reliably moves the visible map (flyTo with a
                              // duration option silently fails in this env).
                              map.current.setView(
                                [preset.latitude, preset.longitude],
                                14,
                                { animate: true }
                              );
                              // After the map settles, analyze the CURRENT viewport
                              // (this is the selected AOI) and overlay the result
                              // over that exact same bbox -> never a floating rect.
                              setTimeout(() => annotate(preset.name), 1200);
                            }}
                                  className="bg-violet-300 hover:bg-violet-500 rounded-xl p-2 text-white"
                                >
                                  <div>
                                    <p>{preset.name}</p>
                                    <p>
                                      {preset.longitude},{preset.latitude}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          ) : null}
          <div className="absolute top-2 right-2 z-[1001]">
            <Hamburger
              direction="right"
              toggled={isHamOpen}
              toggle={setHamOpen}
            />
          </div>
      </main>
    </>
  );
}

export default MapInterface;
