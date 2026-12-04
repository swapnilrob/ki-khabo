import { useRef, useState } from "react";
import { createPost, apiError } from "../../api/community";
import { useAuth } from "../../context/AuthContext";
import { uploadImage, mediaUrl } from "../../utils/media";
import { Card } from "../ui";
import Avatar from "./Avatar";
import "./Post.css";

const MAX = 1000;

// "What are you eating?" box at the top of the feed: text and/or a picture
export default function PostComposer({ onPosted }) {
  const { user } = useAuth();
  const file = useRef(null);
  const [text, setText] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");

  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setUploading(true);
    setError("");
    try {
      setImageUrl(await uploadImage(f, "post"));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if ((!text.trim() && !imageUrl) || posting) return;
    setPosting(true);
    setError("");
    try {
      const { post } = await createPost({ text: text.trim(), imageUrl });
      setText("");
      setImageUrl("");
      onPosted?.(post);
    } catch (err) {
      setError(apiError(err, "Could not share your post"));
    } finally {
      setPosting(false);
    }
  };

  return (
    <Card className="kk-composer">
      <div className="kk-composer__row">
        <Avatar name={user?.name} src={user?.avatarUrl} size="md" />
        <textarea
          className="kk-input kk-composer__text"
          rows={2}
          maxLength={MAX}
          placeholder="What are you eating? Share a find, a tip or a photo…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Write a post"
        />
      </div>

      {(imageUrl || uploading) && (
        <div className="kk-composer__preview">
          {imageUrl ? <img src={mediaUrl(imageUrl)} alt="Your picture" /> : <span>Uploading…</span>}
          {imageUrl && (
            <button className="kk-composer__remove" onClick={() => setImageUrl("")} aria-label="Remove picture">✕</button>
          )}
        </div>
      )}

      {error && <div className="kk-error">{error}</div>}

      <div className="kk-composer__bar">
        <input ref={file} type="file" accept="image/*" hidden onChange={pick} />
        <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => file.current?.click()} disabled={uploading || posting}>
          📷 {imageUrl ? "Change photo" : "Photo"}
        </button>
        <span className="kk-composer__count">{text.length}/{MAX}</span>
        <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={submit} disabled={posting || uploading || (!text.trim() && !imageUrl)}>
          {posting ? "Posting…" : "Post"}
        </button>
      </div>
    </Card>
  );
}
