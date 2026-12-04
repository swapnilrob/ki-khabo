import { Link } from "react-router-dom";
import { Card, Badge } from "../ui";
import "./Social.css";
import "./FoodListCard.css";

/**
 * Grid card for a food list (browse page, profile). Clicking opens
 * /food-lists/:id. `actions` renders extra owner buttons (e.g. delete).
 */
export default function FoodListCard({ list, actions }) {
  return (
    <Card hover className="kk-list-card">
      <Link to={`/food-lists/${list.id}`} className="kk-list-card__link">
        <div className="kk-list-card__head">
          <h3 className="kk-list-card__title">{list.title}</h3>
          {!list.isPublic && <Badge variant="neutral">Private</Badge>}
        </div>
        {list.description && <p className="kk-list-card__desc">{list.description}</p>}
      </Link>

      <div className="kk-list-card__foot">
        <span className="kk-list-card__meta">
          {list.owner?.name ? (
            <Link to={`/users/${list.owner.id}`} className="kk-list-card__owner">{list.owner.name}</Link>
          ) : null}
          {list.owner?.name ? " · " : ""}
          {list.itemCount} item{list.itemCount === 1 ? "" : "s"} · ♥ {list.likeCount || 0} · 💬 {list.commentCount || 0}
        </span>
        {actions}
      </div>
    </Card>
  );
}
