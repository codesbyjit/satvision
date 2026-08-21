import React from "react";
import { Link } from "react-router-dom";
import Slideshow from "./Slideshow";

function Home() {
  return (
    <div className="min-h-screen">
      <div
        style={{
          position: "absolute",
          width: "100%",
          height: "100%",
          left: "0",
          top: "0",
          zIndex: "-1",
          background:
            "linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)",
        }}
      />
      <div>
        <header className="bg-black text-white p-4 pl-8 text-3xl font-semibold flex gap-6">
          <img style={{ height: 35 }} src={"./logo512.png"} alt="Sat Vision logo" />
          <h1>Sat Vision</h1>
        </header>
        <div className="flex h-screen">
          <div className=" w-1/2 grid place-items-center text-lg bg-opacity">
            <div
              className="bg-white text-md p-10 rounded-xl flex flex-col gap-8 bg-opacity-40 bg-clip-padding  m-8 flex flex-col items-center font-semibold"
              style={{ backdropFilter: "blur(20px)" }}
            >
              Identifying Non Residential built-up cluster detection from latest
              medium resolution satellite images for four highly populated
              Indian cities (Mumbai, Delhi, Bangalore and Kolkata)
              <Link to="/map_interface">
                <button className="border-2 text-black border-black hover:bg-black p-2 rounded-xl hover:text-white font-bold">
                  Go to App
                </button>
              </Link>
            </div>
          </div>
          <Slideshow />
        </div>
      </div>
    </div>
  );
}

export default Home;
