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

// Backend API base (Flask on :5000). Change if hosted elsewhere.
const BACKEND = "http://localhost:5000";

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
    console.log("bbox", bbox, "location", loc);
    try {
      const res = await fetch(`${BACKEND}/api/fetch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bbox, location: loc || currentCity }),
      });
      const data = await res.json();
      if (data.image) {
        addOverlay(map, overlayRef, bbox, `data:image/png;base64,${data.image}`);
        const cres = await fetch(`${BACKEND}/api/classify/vgg16-eurosat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ img: data.image }),
        });
        const cdata = await cres.json();
        setEvalParams({
          ...evalParams,
          label: `Predicted class: ${cdata.class_name || cdata.class}`,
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
    image:
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAADMElEQVR4nOzVwQnAIBQFQYXff81RUkQCOyDj1YOPnbXWPmeTRef+/3O/OyBjzh3CD95BfqICMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMK0CMO0TAAD//2Anhf4QtqobAAAAAElFTkSuQmCC",
    area: { l1: 112, l2: 130 },
    color: { l1: "#6c2050", l2: "#ff80c0" },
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
                <div className="h-screen grid place-items-center bg-zinc-100">
                  <div>
                      <button
                        onClick={() => {
                          setIsEvalParams(false);
                          if (overlayRef.current && map.current) {
                            map.current.removeLayer(overlayRef.current);
                            overlayRef.current = null;
                          }
                        }}
                        className="m-2 p-2 bg-white font-bold rounded-xl hover:bg-black hover:text-white"
                      >
                      Back
                    </button>
                  </div>
                  <div className="bg-white p-6 rounded-lg">
                    {/* <img src={evalParams.image}></img> */}
                    <div>
                          <h1 className="font-bold text-2xl bg-white p-2 rounded-xl">
                            Evaluation Parameters
                          </h1>
                          {evalParams && evalParams.label && (
                            <h2 className="pt-2 font-bold text-center text-violet-700">
                              {evalParams.label}
                            </h2>
                          )}
                      <h1 className="pt-2 font-bold text-center">Legend</h1>
                      {evalParams && evalParams.color &&
                        Object.entries(evalParams.color).map((item, index) => {
                          console.log(index, item);
                            return (
                              <div key={index}>
                                <svg className="inline" width="20" height="20">
                                <rect
                                  width="20"
                                  height="20"
                                  style={{
                                    fill: `${item[1]}`,
                                    strokeWidth: "3",
                                    stroke: "rgb(0, 0, 0)",
                                  }}
                                />
                              </svg>
                              <span className="pl-4 inline">
                                {item[0]} - {item[1]}
                              </span>
                            </div>
                          );
                        })}
                      <div className="pt-8">
                        <h1 className="text-center font-bold">
                          Coverage Areas
                        </h1>
                        {evalParams && evalParams.area &&
                          Object.entries(evalParams.area).map((item, index) => {
                          return (
                            <div key={index} className="flex justify-between">
                              <div>{item[0]} (sq.km.):</div>
                              <div>{item[1]}</div>
                            </div>
                          );
                        })}
                        <div className="flex justify-between">
                          <div>Total Area (sq.km.):</div>
                          <div>
                            {Object.values(evalParams.area).reduce(
                              (a, b) => Number(a) + Number(b),
                              0
                            )}
                          </div>
                        </div>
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
