import { useState } from "react";
import { Link } from "react-router-dom";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  InfoWindow,
} from "@vis.gl/react-google-maps";
import { StarRating } from "./ui";

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

// Pin colours are the design tokens' values (--kk-orange, --kk-blue); the
// Maps API needs literal colours, not CSS variables.

// Fallback centre = Dhaka, used when we have no user location and no markers.
const DHAKA = { lat: 23.7806, lng: 90.4193 };

// A restaurant only goes on the map if it has real coordinates.
// GeoJSON stores them as [longitude, latitude]; Google wants { lat, lng }.
const toLatLng = (r) => {
  const [lng, lat] = r.location?.coordinates || [0, 0];
  if (lat === 0 && lng === 0) return null; // default/unset location — skip it
  return { lat, lng };
};

export default function RestaurantMap({ restaurants = [], userCoords = null }) {
  const [openId, setOpenId] = useState(null); // which info window is open

  if (!API_KEY) {
    return (
      <div className="kk-map__missing">
        <p>🗺️ Map needs a Google Maps API key.</p>
        <p>
          Add <code>VITE_GOOGLE_MAPS_API_KEY</code> to <code>client/.env</code>,
          then restart <code>npm run dev</code>.
        </p>
      </div>
    );
  }

  // Keep only restaurants we can actually plot.
  const pins = restaurants
    .map((r) => ({ r, pos: toLatLng(r) }))
    .filter((x) => x.pos);

  // Centre priority: the user's location -> first pin -> Dhaka.
  const center = userCoords || pins[0]?.pos || DHAKA;

  return (
    <div className="kk-map">
      <APIProvider apiKey={API_KEY}>
        <Map
          defaultCenter={center}
          defaultZoom={13}
          mapId="DEMO_MAP_ID"
          gestureHandling="greedy"
          disableDefaultUI={false}
          style={{ width: "100%", height: "100%" }}
        >
          {/* The user's own position (blue pin) */}
          {userCoords && (
            <AdvancedMarker position={userCoords} title="You are here">
              <Pin background="#3B82F6" borderColor="#1A1A1A" glyphColor="#FFFFFF" />
            </AdvancedMarker>
          )}

          {/* One red pin per restaurant */}
          {pins.map(({ r, pos }) => (
            <AdvancedMarker
              key={r._id}
              position={pos}
              onClick={() => setOpenId(r._id)}
            >
              <Pin background="#E8913A" borderColor="#D07E2E" glyphColor="#FFFFFF" />
            </AdvancedMarker>
          ))}

          {/* Info window for the clicked restaurant */}
          {pins.map(({ r, pos }) =>
            openId === r._id ? (
              <InfoWindow
                key={`iw-${r._id}`}
                position={pos}
                onCloseClick={() => setOpenId(null)}
              >
                <div className="kk-map__info">
                  <div className="kk-map__info-name">{r.businessName}</div>
                  <div className="kk-map__info-meta">
                    {r.city} · {r.priceRange}
                  </div>
                  {r.averageRating > 0 && <StarRating value={r.averageRating} count={r.totalReviews} size="sm" />}
                  {typeof r.distance === "number" && (
                    <div className="kk-map__info-distance">
                      {(r.distance / 1000).toFixed(1)} km away
                    </div>
                  )}
                  <Link to={`/restaurant/${r._id}`} className="kk-map__info-link">View menu →</Link>
                </div>
              </InfoWindow>
            ) : null
          )}
        </Map>
      </APIProvider>
    </div>
  );
}