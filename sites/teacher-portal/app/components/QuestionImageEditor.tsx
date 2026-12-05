"use client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useAuth } from "./AuthProvider";
import { QuestionImage } from "./QuestionImage";
import { deleteQuestionImage } from "../../lib/delete-question-image";
import { IMAGE_BUCKET, MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS, type QuestionImage as ImageReference } from "../../lib/question-image";

type Props = { image?: ImageReference; disabled: boolean; onChange: (image: ImageReference | undefined) => void };
export function QuestionImageEditor({ image, disabled, onChange }: Props) {
  const {client,session}=useAuth();
  const currentUserId=useRef(session?.user.id);
  useEffect(()=>{currentUserId.current=session?.user.id;},[session?.user.id]);
  const [solution,setSolution]=useState("Copper sulfate solution"); const [metal,setMetal]=useState("Iron strip");
  const [alt,setAlt]=useState(image?.alt ?? ""); const [caption,setCaption]=useState(image?.caption ?? ""); const [working,setWorking]=useState(false); const [message,setMessage]=useState("");
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];event.target.value="";if(!file)return;
    if(!client || !session){setMessage("Sign in to attach an image.");return;}
    if(!alt.trim()){setMessage("Enter a description before choosing an image.");return;}
    if(!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>MAX_IMAGE_BYTES){setMessage("Choose a PNG, JPEG or WebP image under 5 MB.");return;}
    setWorking(true);setMessage("");
    try {
      // Decode and re-encode via canvas to remove metadata and active content.
      const bitmap=await createImageBitmap(file);
      if(!bitmap.width || !bitmap.height || bitmap.width*bitmap.height>MAX_IMAGE_PIXELS){bitmap.close();throw new Error("Image must be no larger than 12 megapixels.");}
      const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
      const context=canvas.getContext("2d");if(!context){bitmap.close();throw new Error("Could not process the image.");}
      context.drawImage(bitmap,0,0);bitmap.close();
      const blob=await new Promise<Blob | null>(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!blob || blob.size>MAX_IMAGE_BYTES)throw new Error("Processed image exceeds 5 MB. Choose a smaller image.");
      const path=`${session.user.id}/${crypto.randomUUID()}.png`;
      const {error}=await client.storage.from(IMAGE_BUCKET).upload(path,blob,{contentType:"image/png",upsert:false});
      if(error)throw new Error("Could not upload to private image storage. Check storage setup and try again.");
      if(currentUserId.current!==session.user.id)throw new Error("Account changed during upload. Sign in again before attaching this image.");
      onChange({path,alt:alt.trim(),caption:caption.trim()});setAlt("");setCaption("");setMessage("Image attached. Check that it is correct and you have permission to use it.");
    } catch(error){setMessage(error instanceof Error?error.message:"Could not process the image.");} finally {setWorking(false);}
  }
  async function createLabDiagram() {
    if (!client || !session) {setMessage("Sign in to create a figure."); return;}
    const liquid=solution.trim(), strip=metal.trim();
    if (!liquid || !strip || liquid.length>45 || strip.length>45) {setMessage("Enter both labels (up to 45 characters each)."); return;}
    setWorking(true); setMessage("");
    try {
      const canvas=document.createElement("canvas"); canvas.width=1000; canvas.height=600;
      const ctx=canvas.getContext("2d"); if (!ctx) throw new Error("Could not draw the figure.");
      ctx.fillStyle="#fff"; ctx.fillRect(0,0,1000,600); ctx.strokeStyle="#182b33";ctx.lineWidth=6;
      ctx.beginPath();ctx.moveTo(250,130);ctx.lineTo(280,490);ctx.lineTo(660,490);ctx.lineTo(690,130);ctx.stroke();
      ctx.fillStyle="#cbeaf4";ctx.beginPath();ctx.moveTo(266,280);ctx.lineTo(280,488);ctx.lineTo(660,488);ctx.lineTo(676,280);ctx.closePath();ctx.fill();ctx.strokeStyle="#2386a1";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(266,280);ctx.lineTo(676,280);ctx.stroke();
      ctx.fillStyle="#81919a";ctx.fillRect(450,105,42,300);ctx.strokeStyle="#263e48";ctx.lineWidth=3;ctx.strokeRect(450,105,42,300);
      ctx.fillStyle="#142d36";ctx.font="25px sans-serif";ctx.fillText(strip,35,82);ctx.fillText(liquid,35,557);ctx.font="20px sans-serif";ctx.fillText("Illustrative setup — not to scale",620,557);
      ctx.beginPath();ctx.moveTo(160,90);ctx.lineTo(450,150);ctx.moveTo(225,535);ctx.lineTo(345,340);ctx.stroke();
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png")); if(!blob)throw new Error("Could not create the figure.");
      const path=`${session.user.id}/${crypto.randomUUID()}.png`;
      const {error}=await client.storage.from(IMAGE_BUCKET).upload(path,blob,{contentType:"image/png",upsert:false});
      if(error)throw new Error("Could not save the figure. Check your connection and try again.");
      if(currentUserId.current!==session.user.id)throw new Error("Account changed during upload. Reopen your draft.");
      onChange({path,alt:`Illustrative beaker containing ${liquid}, with a ${strip} immersed in the liquid.`,caption:"Illustrative laboratory setup; not to scale."});
    } catch(error) {setMessage(error instanceof Error?error.message:"Could not create the figure.");} finally {setWorking(false);}
  }
  async function permanentlyDelete() {
    if (!client || !session || !image) {setMessage("Sign in as the image owner to delete this file.");return;}
    if (!window.confirm("Permanently delete this image from storage? Other saved drafts using it will lose the image. This cannot be undone.")) return;
    setWorking(true);setMessage("");
    try {
      await deleteQuestionImage(image,session.user.id,paths=>client.storage.from(IMAGE_BUCKET).remove(paths));
      if (currentUserId.current!==session.user.id) throw new Error("Account changed. Reopen your draft to check the image status.");
      onChange(undefined);setMessage("Image permanently deleted. Other drafts using it will no longer show it.");
    } catch(error) {setMessage(error instanceof Error ? error.message : "Could not delete the image.");}
    finally {setWorking(false);}
  }
  return <section className="image-editor"><h3>Question image</h3><p className="review-info">Attach a figure you have permission to use. Images are private to your account. Review labels and accuracy before use. AI generation currently uses the text sources and does not inspect this image.</p>{image ? <><QuestionImage image={image}/><label className="field-label">IMAGE DESCRIPTION <span>REQUIRED FOR ACCESSIBILITY</span><input value={alt} maxLength={500} onChange={event=>setAlt(event.target.value)} disabled={disabled||working}/></label><label className="field-label">CAPTION <span>OPTIONAL</span><input value={caption} maxLength={500} onChange={event=>setCaption(event.target.value)} disabled={disabled||working}/></label><div className="editor-actions"><button type="button" className="outline" disabled={disabled||working||!alt.trim()||(alt.trim()===image.alt&&caption.trim()===image.caption)} onClick={()=>{onChange({...image,alt:alt.trim(),caption:caption.trim()});setMessage("Image description updated; review this question again.");}}>Save image details</button><button type="button" className="outline" disabled={disabled||working} onClick={()=>{onChange(undefined);setMessage("Image removed from this question; the stored file is retained.");}}>Remove from question</button><button type="button" className="outline" disabled={disabled||working} onClick={()=>void permanentlyDelete()}>Permanently delete file</button></div></> : <><label className="field-label">IMAGE DESCRIPTION <span>REQUIRED FOR ACCESSIBILITY</span><input value={alt} maxLength={500} onChange={event=>setAlt(event.target.value)} disabled={disabled||working} placeholder="For example, a circuit with a battery and two resistors"/></label><label className="field-label">CAPTION <span>OPTIONAL</span><input value={caption} maxLength={500} onChange={event=>setCaption(event.target.value)} disabled={disabled||working}/></label><details><summary>Create a laboratory diagram</summary><p className="review-info">Draw a simple beaker and strip. Check that the labels and setup match the question; this does not simulate a reaction.</p><label className="field-label">LIQUID LABEL<input maxLength={45} value={solution} disabled={disabled||working} onChange={event=>setSolution(event.target.value)}/></label><label className="field-label">STRIP LABEL<input maxLength={45} value={metal} disabled={disabled||working} onChange={event=>setMetal(event.target.value)}/></label><button type="button" className="outline" disabled={disabled||working||!solution.trim()||!metal.trim()} onClick={()=>void createLabDiagram()}>Create lab diagram</button></details><label className={`outline upload ${disabled||working?"disabled":""}`}>{working?"Uploading…":"Choose image"}<input aria-label="Choose question image" type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||working} onChange={upload}/></label></>}{message && <p role="status" className="review-info">{message}</p>}</section>;
}
