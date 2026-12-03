using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using NarrativeGen.Runtime;
using NarrativeGen.Serialization;

namespace NarrativeGen.Tests
{
    public class DynamicPremiseRuntimeTests
    {
        private static JArray FrameListToJArray(IEnumerable<ScreenFrame> frames)
        {
            var array = new JArray();
            foreach (var frame in frames)
            {
                array.Add(JToken.Parse(frame.ToJson()));
            }
            return array;
        }

        [Test]
        [TestCase("cheeseburger-weight", new[] { "look_detective_a", "verify_detective_a" })]
        [TestCase("brass-weight", new[] { "look_baker", "tell_baker_clerk", "look_clerk", "verify_baker" })]
        [TestCase("sandstone-expedition", new[] { "bridge__look_surveyor_ren", "bridge__verify_surveyor_ren", "go_alcove", "alcove__look_surveyor_ren", "alcove__verify_surveyor_ren" })]
        [TestCase("canyon-traverse-survey", new[] { "bridge_scan__look_pilot_ren", "bridge_scan__verify_pilot_ren", "go_wind_gorge", "wind_gorge__look_pilot_ren", "wind_gorge__verify_pilot_ren", "go_relay_post", "relay_post__look_pilot_ren", "relay_post__verify_pilot_ren" })]
        [TestCase("harbor-bell-rumor", new[] { "look_pilot", "look_watchman", "ask_mishear_apprentice_watchman", "lie_watchman_broker", "look_broker", "look_apprentice", "verify_watchman" })]
        public void PremiseStoryGenerator_MatchesTypeScriptScreenFrames(string name, string[] path)
        {
            var dir = TestContext.CurrentContext.TestDirectory;
            var premiseJson = File.ReadAllText(Path.Combine(dir, "Premises", name + ".json"));
            var premise = JsonConvert.DeserializeObject<StoryPremise>(premiseJson, JsonSettings.Create())!;
            var generated = PremiseStoryGenerator.GenerateStory(premise);

            var expectedDoc = JObject.Parse(File.ReadAllText(Path.Combine(dir, "ScreenFrames", name + ".json")));
            var expectedFrames = (JArray)expectedDoc["frames"]!;

            var builder = new ScreenFrameBuilder(generated.Model);
            var actualFrames = new List<ScreenFrame> { builder.Current };
            foreach (var cid in path)
            {
                actualFrames.Add(builder.Choose(cid));
            }
            var actualArray = FrameListToJArray(actualFrames);

            Assert.That(actualArray.Count, Is.EqualTo(expectedFrames.Count));
            Assert.That(actualArray.ToString(), Does.Not.Contain("{@"));
            for (var i = 0; i < expectedFrames.Count; i++)
            {
                Assert.That(
                    JToken.DeepEquals(actualArray[i], expectedFrames[i]),
                    Is.True,
                    $"{name} frame[{i}] mismatch.\nExpected: {expectedFrames[i]}\nActual: {actualArray[i]}");
            }
            if (name == "sandstone-expedition")
            {
                var probSum = 0.0;
                foreach (var e in generated.Derivation.Endings) probSum += e.Probability;
                Assert.That(probSum, Is.EqualTo(1.0).Within(0.01));
            }
            Assert.That(generated.Derivation.SearchMode, Is.EqualTo(name == "harbor-bell-rumor" ? "bounded" : "exact"));
        }

        [Test]
        public void LexiconRepetitionAvoidance_And_EntityTildeTracking_WorkAcrossSteps()
        {
            const string modelJson = """
            {
              "modelType": "adventure-playthrough",
              "startNode": "n1",
              "paraphraseLexicon": {
                "greeting": ["やあ", "おはよう"]
              },
              "entities": {
                "rock": {
                  "id": "rock",
                  "name": "砂岩",
                  "properties": {
                    "hardness": { "key": "hardness", "type": "number", "defaultValue": 4 },
                    "color": { "key": "color", "type": "string", "defaultValue": "red" }
                  }
                }
              },
              "nodes": {
                "n1": {
                  "id": "n1",
                  "text": "{@greeting}。[rock~]",
                  "choices": [{ "id": "next", "text": "進む", "target": "n2" }]
                },
                "n2": {
                  "id": "n2",
                  "text": "{@greeting}。[rock~]",
                  "choices": []
                }
              }
            }
            """;

            var model = Engine.LoadModel(modelJson);
            var builder = new ScreenFrameBuilder(model);
            var first = string.Join(" ", builder.Current.ParagraphTexts);
            var second = string.Join(" ", builder.Choose("next").ParagraphTexts);

            Assert.That(first, Does.Contain("やあ").Or.Contain("おはよう"));
            Assert.That(second, Does.Contain("やあ").Or.Contain("おはよう"));
            Assert.That(first, Is.Not.EqualTo(second));
        }

        [Test]
        public void RegenerateWithExpression_PreservesLexiconTemplatesAndDescriptions()
        {
            var dir = TestContext.CurrentContext.TestDirectory;
            var premiseJson = File.ReadAllText(Path.Combine(dir, "Premises", "canyon-traverse-survey.json"));
            var premise = PremiseStoryGenerator.FromJson(premiseJson);
            var initial = PremiseStoryGenerator.GenerateStory(premise);

            initial.Model.ParaphraseLexicon!["gorge_gust"] = new List<ParaphraseVariant>
            {
                new() { Text = "C#で保持された突風文" }
            };
            initial.Model.ConversationTemplates!.Add(new ConversationTemplate
            {
                Id = "csharp_authored_tpl",
                Trigger = new TemplateTrigger(),
                Text = "C#追記: {@gorge_gust}",
                InsertContext = "append",
                Priority = 90,
                MaxUses = 1,
            });
            initial.Model.Entities!["gorge_windwall"].Description = "C#改訂済みの説明";

            var updated = PremiseStoryGenerator.FromJson(premiseJson);
            updated.Entities["bridge_barometer"].Properties!["pressure_drop"].DefaultValue = 22.0;

            var rebuilt = PremiseStoryGenerator.RegenerateWithExpression(updated, initial.Model);
            Assert.That(rebuilt.Model.Entities!["bridge_barometer"].Properties!["pressure_drop"].DefaultValue, Is.EqualTo(22.0));
            Assert.That(rebuilt.Model.ParaphraseLexicon!["gorge_gust"][0].Text, Is.EqualTo("C#で保持された突風文"));
            Assert.That(rebuilt.Model.ConversationTemplates!.Exists(t => t.Id == "csharp_authored_tpl"), Is.True);
            Assert.That(rebuilt.Model.Entities!["gorge_windwall"].Description, Is.EqualTo("C#改訂済みの説明"));
        }

        private static StoryPremise MakeNPeoplePremise(int count)
        {
            var present = new List<string>();
            var characters = new Dictionary<string, NarrativeCharacter>();
            var beliefs = new List<PremiseBelief>();
            for (int i = 1; i <= count; i++)
            {
                var id = $"p{i}";
                present.Add(id);
                var acc = Math.Round(0.9 - ((i - 1) % 4) * 0.15, 2);
                var tol = Math.Round(0.05 + ((i - 1) % 4) * 0.12, 2);
                var exp = i % 2 == 1 ? 10.0 : 12.0;
                characters[id] = new NarrativeCharacter
                {
                    Id = id,
                    Name = $"人物{i}",
                    Profiles = new List<NarrativeKnowledgeProfile> { new() { Domain = "craft", Accuracy = acc, Tolerance = tol } }
                };
                beliefs.Add(new PremiseBelief
                {
                    Character = id,
                    Entity = "item",
                    Domain = "craft",
                    Expectations = new Dictionary<string, double> { ["weight"] = exp }
                });
            }
            return new StoryPremise
            {
                Title = $"{count}人前提",
                Entities = new Dictionary<string, Entity>
                {
                    ["item"] = new()
                    {
                        Id = "item",
                        Name = "分銅",
                        Properties = new Dictionary<string, PropertyDef>
                        {
                            ["weight"] = new() { Key = "weight", Type = "number", DefaultValue = 12.0 }
                        }
                    }
                },
                Characters = characters,
                Beliefs = beliefs,
                Scene = new PremiseScene { Present = present, Focus = "item" },
                Intent = new StoryIntent { Include = new List<string> { "shared" } },
                Wording = new PremiseWording { PropertyNames = new Dictionary<string, string> { ["weight"] = "重さ" } }
            };
        }

        [Test]
        [TestCase(4)]
        [TestCase(6)]
        [TestCase(8)]
        public void BoundedSearch_ScalesUnderOneSecondDeterministically(int count)
        {
            var warmup = PremiseStoryGenerator.GenerateStory(MakeNPeoplePremise(4));
            Assert.That(warmup.Derivation.SearchMode, Is.EqualTo("bounded"));

            var premise = MakeNPeoplePremise(count);
            var sw = Stopwatch.StartNew();
            var run1 = PremiseStoryGenerator.GenerateStory(premise);
            sw.Stop();
            var run2 = PremiseStoryGenerator.GenerateStory(premise);

            Assert.That(sw.ElapsedMilliseconds, Is.LessThan(1000));
            Assert.That(run1.Derivation.SearchMode, Is.EqualTo("bounded"));
            Assert.That(run1.Derivation.MainLine.Count, Is.GreaterThan(0));
            Assert.That(
                JsonConvert.SerializeObject(run1.Derivation.MainLine, JsonSettings.Create()),
                Is.EqualTo(JsonConvert.SerializeObject(run2.Derivation.MainLine, JsonSettings.Create())));

            var builder = new ScreenFrameBuilder(run1.Model);
            foreach (var step in run1.Derivation.MainLine)
            {
                Assert.That(builder.Current.NodeId, Is.EqualTo(step.From));
                var choiceId = step.Action.Key.Replace(':', '_').Replace('>', '_');
                Assert.That(builder.Current.AllChoices.Any(c => c.Id == choiceId), Is.True);
                builder.Choose(choiceId);
                Assert.That(builder.Current.NodeId, Is.EqualTo(step.To));
            }
            Assert.That(builder.Current.Ending, Is.True);
        }

        [Test]
        public void BoundedSearch_ApproximatesExactWithin5PercentOn3People()
        {
            var dir = TestContext.CurrentContext.TestDirectory;
            var premiseJson = File.ReadAllText(Path.Combine(dir, "Premises", "cheeseburger-weight.json"));
            var premise = PremiseStoryGenerator.FromJson(premiseJson);
            var exact = PremiseStoryGenerator.GenerateStory(premise, new GenerateStoryOptions { SearchMode = "exact" });
            var bounded = PremiseStoryGenerator.GenerateStory(premise, new GenerateStoryOptions { SearchMode = "bounded", Rollouts = 3000 });

            Assert.That(exact.Derivation.SearchMode, Is.EqualTo("exact"));
            Assert.That(bounded.Derivation.SearchMode, Is.EqualTo("bounded"));
            foreach (var e in exact.Derivation.Endings)
            {
                var approx = bounded.Derivation.Endings.FirstOrDefault(x => x.Ending == e.Ending)?.Probability ?? 0.0;
                Assert.That(Math.Abs(approx - e.Probability), Is.LessThanOrEqualTo(0.05));
            }
        }

        [Test]
        public void CommunicationMechanics_HearsayLiesAndMishearing_WorkAndPlayToEnding()
        {
            StoryPremise MakeHearsay(double decay) => new()
            {
                Title = "又聞き",
                Entities = new Dictionary<string, Entity>
                {
                    ["obj"] = new() { Id = "obj", Name = "計測器", Properties = new() { ["level"] = new() { Key = "level", Type = "number", DefaultValue = 120.0 } } }
                },
                Characters = new()
                {
                    ["a"] = new() { Id = "a", Name = "A", Profiles = new() { new() { Domain = "d", Accuracy = 0.9, Tolerance = 0.05 } } },
                    ["b"] = new() { Id = "b", Name = "B", Profiles = new() { new() { Domain = "d", Accuracy = 0.5, Tolerance = 0.08 } } },
                    ["c"] = new() { Id = "c", Name = "C", Profiles = new() { new() { Domain = "d", Accuracy = 0.9, Tolerance = 0.05 } } },
                },
                Beliefs = new()
                {
                    new() { Character = "a", Entity = "obj", Domain = "d", Expectations = new() { ["level"] = 100.0 } },
                    new() { Character = "b", Entity = "obj", Domain = "d", Expectations = new() { ["level"] = 115.0 } },
                    new() { Character = "c", Entity = "obj", Domain = "d", Expectations = new() { ["level"] = 118.0 } },
                },
                Scene = new PremiseScene { Present = new() { "a", "b", "c" }, Focus = "obj" },
                Intent = new StoryIntent { Include = new() { "relayed", "realized" } },
                Communication = new PremiseCommunication { Hearsay = new PremiseHearsayOptions { Enabled = true, Decay = decay, MaxHops = 2 } }
            };
            var lowDecay = PremiseStoryGenerator.GenerateStory(MakeHearsay(0.1));
            var highDecay = PremiseStoryGenerator.GenerateStory(MakeHearsay(0.9));
            Assert.That(lowDecay.Derivation.Warnings, Is.Empty);
            Assert.That(lowDecay.Derivation.MainLine.Any(s => s.Action.Relayed == true), Is.True);
            PerceptionFact? FindRelayedB(StoryDerivation d) =>
                d.Scenes.Values.SelectMany(sc => sc.Options)
                    .FirstOrDefault(o => o.Actor == "b" && (o.Perception?.RelayedFrom?.Count ?? 0) > 0 && (o.Perception?.HeardFrom?.Contains("c") ?? false))
                    ?.Perception;
            var fLow = FindRelayedB(lowDecay.Derivation);
            var fHigh = FindRelayedB(highDecay.Derivation);
            Assert.That(fLow, Is.Not.Null);
            Assert.That(fHigh, Is.Not.Null);
            Assert.That(fHigh!.Expected, Is.GreaterThan(fLow!.Expected));

            var concealPremise = new StoryPremise
            {
                Title = "隠蔽の嘘",
                Entities = new() { ["box"] = new() { Id = "box", Name = "箱", Properties = new() { ["weight"] = new() { Key = "weight", Type = "number", DefaultValue = 100.0 } } } },
                Characters = new()
                {
                    ["a"] = new() { Id = "a", Name = "A", Profiles = new() { new() { Domain = "d", Accuracy = 0.9, Tolerance = 0.05 } } },
                    ["b"] = new() { Id = "b", Name = "B", Profiles = new() { new() { Domain = "d", Accuracy = 0.4, Tolerance = 0.25 } } },
                },
                Beliefs = new()
                {
                    new() { Character = "a", Entity = "box", Domain = "d", Expectations = new() { ["weight"] = 60.0 } },
                    new() { Character = "b", Entity = "box", Domain = "d", Expectations = new() { ["weight"] = 70.0 } },
                },
                Scene = new PremiseScene { Present = new() { "a", "b" }, Focus = "box" },
                Intent = new StoryIntent { Include = new() { "lied", "dissolved" } },
                Communication = new PremiseCommunication
                {
                    Lies = new PremiseLiesOptions { Enabled = true, Rules = new() { new() { Character = "a", Mode = "conceal", Tendency = 0.8 } } }
                }
            };
            var conceal = PremiseStoryGenerator.GenerateStory(concealPremise);
            Assert.That(conceal.Derivation.MainLine.Any(s => s.Action.Kind == "lie"), Is.True);
            Assert.That(conceal.Derivation.MainLine.Any(s => s.Action.Result == "dissolved"), Is.True);

            var defaultLie = PremiseStoryGenerator.GenerateStory(new StoryPremise
            {
                Title = "誇張の嘘",
                Entities = concealPremise.Entities,
                Characters = concealPremise.Characters,
                Beliefs = new()
                {
                    new() { Character = "a", Entity = "box", Domain = "d", Expectations = new() { ["weight"] = 60.0 } },
                    new() { Character = "b", Entity = "box", Domain = "d", Expectations = new() { ["weight"] = 95.0 } },
                },
                Scene = concealPremise.Scene,
                Intent = new StoryIntent { Include = new() { "lied", "realized" } },
                Communication = new PremiseCommunication
                {
                    Lies = new PremiseLiesOptions { Enabled = true, DefaultMode = "exaggerate", DefaultTendency = 0.7 }
                }
            });
            Assert.That(defaultLie.Derivation.MainLine.Any(s => s.Action.Kind == "lie" && s.Action.LieMode == "exaggerate"), Is.True);
            Assert.That(defaultLie.Derivation.MainLine.Any(s => s.Action.Result == "realized"), Is.True);

            var mishearRes = PremiseStoryGenerator.GenerateStory(new StoryPremise
            {
                Title = "聞き違い",
                Entities = new() { ["p"] = new() { Id = "p", Name = "瓶", Properties = new() { ["mass"] = new() { Key = "mass", Type = "number", DefaultValue = 100.0 } } } },
                Characters = new()
                {
                    ["a"] = new() { Id = "a", Name = "A", Profiles = new() { new() { Domain = "d", Accuracy = 0.9, Tolerance = 0.05 } } },
                    ["b"] = new() { Id = "b", Name = "B", Profiles = new() { new() { Domain = "d", Accuracy = 0.2, Tolerance = 0.1 } } },
                },
                Beliefs = new()
                {
                    new() { Character = "a", Entity = "p", Domain = "d", Expectations = new() { ["mass"] = 90.0 } },
                    new() { Character = "b", Entity = "p", Domain = "d", Expectations = new() { ["mass"] = 100.0 } },
                },
                Scene = new PremiseScene { Present = new() { "a", "b" }, Focus = "p" },
                Intent = new StoryIntent { Include = new() { "misheard", "realized" } },
                Communication = new PremiseCommunication { Mishearing = new PremiseMishearingOptions { Enabled = true, Rate = 0.8, ShiftFactor = 0.5 } }
            });
            Assert.That(mishearRes.Derivation.MainLine.Any(s => s.Action.Misheard == true), Is.True);
            Assert.That(mishearRes.Derivation.MainLine.Any(s => (s.Action.Perception?.MisheardFrom?.Count ?? 0) > 0), Is.True);
            Assert.That(mishearRes.Derivation.MainLine.Any(s => s.Action.Result == "realized"), Is.True);

            var combinedPremise = MakeNPeoplePremise(4);
            combinedPremise.Intent = new StoryIntent { Include = new() { "lied", "misheard" } };
            combinedPremise.Communication = new PremiseCommunication
            {
                Hearsay = new PremiseHearsayOptions { Enabled = true, Decay = 0.5, MaxHops = 2 },
                Lies = new PremiseLiesOptions { Enabled = true, DefaultMode = "conceal", DefaultTendency = 0.4 },
                Mishearing = new PremiseMishearingOptions { Enabled = true, Rate = 0.6, ShiftFactor = 0.3 },
            };
            var combined = PremiseStoryGenerator.GenerateStory(combinedPremise);
            Assert.That(combined.Derivation.SearchMode, Is.EqualTo("bounded"));
            var combinedBuilder = new ScreenFrameBuilder(combined.Model);
            foreach (var step in combined.Derivation.MainLine)
            {
                combinedBuilder.Choose(step.Action.Key.Replace(':', '_').Replace('>', '_'));
            }
            Assert.That(combinedBuilder.Current.Ending, Is.True);
        }
    }
}
