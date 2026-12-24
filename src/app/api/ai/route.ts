import { NextResponse } from "next/server";
import { getGeminiClient } from "@/lib/gemini";

export async function POST(req: Request) {
    const { text } = await req.json();
    const ai = getGeminiClient();

    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: text,
    });

    return NextResponse.json({ reply: response.text });
}