"use client";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { IMAGE_BUCKET, ownsQuestionImage, type QuestionImage as ImageReference } from "../../lib/question-image";

export function QuestionImage({ image }: { image: ImageReference }) {
  const {client, session} = useAuth();
  const [state, setState] = useState<{path:string;url:string;error:string}>({path:"",url:"",error:""});
  useEffect(()=>{
    let active=true; let objectUrl="";
    if (!client || !session || !ownsQuestionImage(image,session.user.id)) return;
    void client.storage.from(IMAGE_BUCKET).download(image.path).then(({data,error})=>{
      if (!active) return;
      if (error || !data) {setState({path:image.path,url:"",error:"Image unavailable. Check your access and connection."});return;}
      objectUrl=URL.createObjectURL(data);setState({path:image.path,url:objectUrl,error:""});
    });
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[client,session,image]);
  if (!session || !ownsQuestionImage(image,session.user.id)) return <p role="status" className="warning">Sign in as the image owner to view this figure.</p>;
  if (state.path !== image.path || (!state.url && !state.error)) return <p role="status">Loading figure…</p>;
  if (state.error) return <p role="status" className="warning">{state.error}</p>;
  // Private Blob URLs cannot be fetched by the server-side image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <figure className="question-image"><img src={state.url} alt={image.alt}/>{image.caption && <figcaption>{image.caption}</figcaption>}</figure>;
}
